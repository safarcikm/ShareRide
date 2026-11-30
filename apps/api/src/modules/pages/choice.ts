// The driver's choice of PuffinRide's Facebook Page and Instagram (spec 38,
// 3.2; R38.1): the networks the box named at publishing, or that Share
// this ride's switch turned on later, each a `page_posts` row that the job
// posts when due. Turning it off cancels what is still due; after posting
// it takes the ride off for good, and the job removes the Facebook post.
import type { TripPages } from "@shareride/contracts";
import { schema } from "@shareride/db";
import { tooLateToPost, type PageNetwork } from "@shareride/domain";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Queryable, Transaction } from "../bookings/seats.ts";

const { pagePosts, trips } = schema;

const minute = 60_000;

/** What `pagesOf` reads of a ride's posts. */
export interface PagePostView {
  readonly network: PageNetwork;
  readonly status: string;
  readonly dueAt: Date;
  readonly postedAt: Date | null;
  readonly metaLink: string | null;
}

/** What `pagesOf` reads of the trip. */
export interface TripForPages {
  readonly status: string;
  readonly departsAt: Date | null;
  readonly pagesTakenOffAt: Date | null;
}

const none: TripPages = { state: "none", networks: [], at: null, facebookLink: null };

/** The networks of these rows, in the order of `pageNetworks`. */
const networksOf = (rows: readonly PagePostView[]): PageNetwork[] =>
  (["facebook", "instagram"] as const).filter((network) =>
    rows.some((row) => row.network === network),
  );

const earliest = (dates: readonly Date[]): string | null =>
  dates.length === 0
    ? null
    : new Date(Math.min(...dates.map((date) => date.getTime()))).toISOString();

/**
 * Where a ride stands on the pages, for Share this ride (spec 38, 3.2,
 * item 4). `enabled` holds the networks whose switch is on and set up.
 * A ride that went up keeps its part while the switches are off, so its
 * driver can still take it off (spec 38, 7).
 */
export function pagesOf(
  rows: readonly PagePostView[],
  trip: TripForPages,
  now: Date,
  enabled: readonly PageNetwork[],
): TripPages {
  if (trip.status !== "published") return none;
  const wentUp = rows.filter((row) => row.postedAt !== null);
  if (trip.pagesTakenOffAt !== null) {
    return { state: "taken_off", networks: networksOf(wentUp), at: null, facebookLink: null };
  }
  if (wentUp.length > 0) {
    const facebook = wentUp.find((row) => row.network === "facebook" && row.status === "posted");
    return {
      state: "posted",
      networks: networksOf(wentUp),
      at: earliest(wentUp.flatMap((row) => (row.postedAt === null ? [] : [row.postedAt]))),
      facebookLink: facebook?.metaLink ?? null,
    };
  }
  if (enabled.length === 0) return none;
  if (trip.departsAt === null || tooLateToPost(trip.departsAt, now)) return none;
  const due = rows.filter((row) => row.status === "due" && enabled.includes(row.network));
  if (due.length > 0) {
    return {
      state: "due",
      networks: networksOf(due),
      at: earliest(due.map((row) => row.dueAt)),
      facebookLink: null,
    };
  }
  // Never posted: turning it on posts it on the networks it can still go
  // on, not those given up or skipped (a ride is posted once a network).
  const open = enabled.filter((network) => {
    const row = rows.find((candidate) => candidate.network === network);
    return row === undefined || row.status === "cancelled";
  });
  return open.length === 0 ? none : { state: "off", networks: open, at: null, facebookLink: null };
}

/** The posts of these trips, for `pagesOf`. */
export async function pagePostsOf(
  q: Queryable,
  tripIds: readonly string[],
): Promise<(PagePostView & { readonly tripId: string })[]> {
  if (tripIds.length === 0) return [];
  const rows = await q
    .select({
      tripId: pagePosts.tripId,
      network: pagePosts.network,
      status: pagePosts.status,
      dueAt: pagePosts.dueAt,
      postedAt: pagePosts.postedAt,
      metaLink: pagePosts.metaLink,
    })
    .from(pagePosts)
    .where(inArray(pagePosts.tripId, [...tripIds]));
  return rows.flatMap((row) =>
    row.tripId === null
      ? []
      : [{ ...row, tripId: row.tripId, network: row.network as PageNetwork }],
  );
}

/**
 * The driver chose these networks for the trip: each is due in
 * `dueInMinutes`, or, for one turned off before it went out, when it was
 * due before if that is later ("on again puts it back", 3.2, item 5). A
 * network given up or skipped stays so.
 */
export async function choosePages(
  tx: Transaction,
  tripId: string,
  networks: readonly PageNetwork[],
  now: Date,
  dueInMinutes: number,
): Promise<void> {
  await tx
    .update(trips)
    .set({ postOnPages: [...networks], updatedAt: now })
    .where(eq(trips.id, tripId));
  if (networks.length === 0) return;
  const dueAt = new Date(now.getTime() + dueInMinutes * minute);
  await tx
    .insert(pagePosts)
    .values(networks.map((network) => ({ tripId, network, status: "due", dueAt })))
    .onConflictDoUpdate({
      target: [pagePosts.tripId, pagePosts.network],
      set: {
        status: "due",
        dueAt: sql`greatest(${pagePosts.dueAt}, excluded.due_at)`,
        // Tries kept: after one whose answer was lost, the job looks for
        // the post before posting again.
        nextTryAt: null,
        failingSince: null,
        lastError: null,
        updatedAt: now,
      },
      setWhere: eq(pagePosts.status, "cancelled"),
    });
}

/**
 * The driver turned posting off (3.2, item 5): what is still due is
 * cancelled, and a ride that went up is taken off for good, which the job
 * acts on (the Facebook post removed, the operator told of a story).
 */
export async function takeOff(tx: Transaction, tripId: string, now: Date): Promise<void> {
  await tx
    .update(pagePosts)
    .set({ status: "cancelled", updatedAt: now })
    .where(and(eq(pagePosts.tripId, tripId), eq(pagePosts.status, "due")));
  const [wentUp] = await tx
    .select({ id: pagePosts.id })
    .from(pagePosts)
    .where(and(eq(pagePosts.tripId, tripId), isNotNull(pagePosts.postedAt)))
    .limit(1);
  await tx
    .update(trips)
    .set({
      postOnPages: [],
      ...(wentUp === undefined
        ? {}
        : {
            pagesTakenOffAt: sql`coalesce(${trips.pagesTakenOffAt}, ${now.toISOString()}::timestamptz)`,
          }),
      updatedAt: now,
    })
    .where(eq(trips.id, tripId));
}

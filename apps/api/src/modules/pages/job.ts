// Posts each new ride on PuffinRide's Facebook Page and as an Instagram
// story, changes the Facebook post when the ride changes and removes it
// when the ride goes (spec 38, 3.1 and 3.3 to 3.6; ADR 0058). Run every
// minute where the token is set. Each row is taken under its own lock
// (`for update skip locked`), so two servers during a deploy post it once.
import { createHash } from "node:crypto";
import { schema, type Database } from "@shareride/db";
import {
  handOverDue,
  nextTryAt,
  pagePostStep,
  pagePostTimes,
  type PageNetwork,
  type PagePostStatus,
  type PagePostStep,
  type RideAsFindShowsIt,
} from "@shareride/domain";
import { pagePostMessage } from "@shareride/i18n";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Logger } from "../../logger.ts";
import {
  PagePublishError,
  type PagePost,
  type PagePublisher,
} from "../../platform/page-publisher.ts";
import { notSuspended } from "../account/standing.ts";
import { occupancyNow, type Queryable, type Transaction } from "../bookings/seats.ts";
import { nameOf } from "../meeting-points/service.ts";
import { recordEvents } from "../notifications/outbox.ts";
import { shown } from "../privacy/hidden.ts";

const { meetingPoints, pagePostingState, pagePosts, segments, trips, tripStops, users } = schema;

type Row = typeof pagePosts.$inferSelect;

export interface PagePostingJobDependencies {
  readonly db: Database;
  readonly publisher: PagePublisher;
  readonly clock: () => Date;
  readonly logger: Logger;
  /** Sentry: a post given up, or the token stopping (3.6, item 4). */
  readonly captureError: (error: unknown, tags: Readonly<Record<string, string>>) => void;
  /** The website, for a ride's page; the API, for its story picture (3.4). */
  readonly links: { readonly webApp: string; readonly api: string };
  /** A keyed hash of the token in use: a stop holds for this token only. */
  readonly tokenFingerprint: string;
  /** The networks whose console switch is on and that are set up (3.6). */
  readonly switches: () => Promise<readonly PageNetwork[]>;
}

export interface PagePostingRun {
  readonly posted: number;
  readonly changed: number;
  readonly removed: number;
  readonly skipped: number;
  readonly failed: number;
}

/** The hash of a post's words, to tell when they changed (3.5). */
export function wordsHashOf(message: string): string {
  return createHash("sha256").update(message).digest("hex");
}

/** A ride as Find shows it now, with the words of its Facebook post. */
interface RideNow {
  readonly ride: RideAsFindShowsIt;
  readonly message: string;
  readonly wordsHash: string;
}

/** The rides of these trips as Find shows them at `now` (3.1, item 3). */
async function ridesOf(
  q: Queryable,
  tripIds: readonly string[],
  now: Date,
): Promise<Map<string, RideNow>> {
  if (tripIds.length === 0) return new Map();
  const [tripRows, stopRows, stretches, occupancy] = await Promise.all([
    q
      .select({
        id: trips.id,
        status: trips.status,
        departsAt: trips.departsAt,
        bookingMode: trips.bookingMode,
        chosen: trips.postOnPages,
        // A driver deleting their account is hidden at once, and a suspended
        // one's rides take nobody new: Find shows neither (spec 9, spec 11).
        driverShown: sql<boolean>`(${shown(users)} and ${notSuspended(now)})`,
      })
      .from(trips)
      .innerJoin(users, eq(users.id, trips.driverId))
      .where(inArray(trips.id, [...tripIds])),
    q
      .select({
        tripId: tripStops.tripId,
        nameIs: meetingPoints.nameIs,
        nameEn: meetingPoints.nameEn,
      })
      .from(tripStops)
      .innerJoin(meetingPoints, eq(meetingPoints.id, tripStops.meetingPointId))
      .where(and(inArray(tripStops.tripId, [...tripIds]), isNull(tripStops.removedAt)))
      .orderBy(asc(tripStops.tripId), asc(tripStops.position)),
    q
      .select({
        tripId: segments.tripId,
        position: segments.position,
        capacity: segments.capacity,
        occupancy: segments.occupancy,
      })
      .from(segments)
      .where(inArray(segments.tripId, [...tripIds])),
    occupancyNow(q, tripIds, now),
  ]);
  const rides = new Map<string, RideNow>();
  for (const trip of tripRows) {
    if (trip.departsAt === null) continue;
    const stopNames = stopRows.filter((stop) => stop.tripId === trip.id).map(nameOf);
    const message = pagePostMessage({
      stopNames,
      departsAt: trip.departsAt,
      bookingMode: trip.bookingMode === "approval" ? "approval" : "instant",
    });
    rides.set(trip.id, {
      ride: {
        shown: trip.status === "published" && trip.driverShown && now < trip.departsAt,
        // A seat free on one stretch at least: Find lists that part.
        bookable: stretches.some(
          (stretch) =>
            stretch.tripId === trip.id &&
            occupancy(trip.id, stretch.position, stretch.occupancy) < stretch.capacity,
        ),
        departsAt: trip.departsAt,
        chosen: trip.chosen.filter(
          (network): network is PageNetwork => network === "facebook" || network === "instagram",
        ),
      },
      message,
      wordsHash: wordsHashOf(message),
    });
  }
  return rides;
}

/** Rows with something to do now: due posts, and Facebook posts that are up (3.5). */
const waiting = (now: Date) =>
  and(
    or(
      and(eq(pagePosts.status, "due"), lte(pagePosts.dueAt, now)),
      and(eq(pagePosts.status, "posted"), eq(pagePosts.network, "facebook")),
    ),
    or(isNull(pagePosts.nextTryAt), lte(pagePosts.nextTryAt, now)),
  );

const networkOf = (row: Row) => row.network as PageNetwork;

export function createPagePostingJob(dependencies: PagePostingJobDependencies) {
  const { db, publisher, clock, logger, captureError, links, tokenFingerprint } = dependencies;

  const tripLink = (tripId: string) => `${links.webApp}/trips/${tripId}`;
  const storyPicture = (tripId: string) => `${links.api}/v1/trips/${tripId}/story.jpg?lang=is`;

  return {
    async runOnce(): Promise<PagePostingRun> {
      const now = clock();
      const counts = { posted: 0, changed: 0, removed: 0, skipped: 0, failed: 0 };
      const on = new Set(await dependencies.switches());
      /** Stories in the last 24 hours, asked of Meta once a run, when a story is due. */
      let stories: number | undefined;

      await db.insert(pagePostingState).values({ id: 1 }).onConflictDoNothing();
      const [state] = await db.select().from(pagePostingState).where(eq(pagePostingState.id, 1));
      let stopped = state?.stoppedTokenFingerprint === tokenFingerprint;
      if (state !== undefined && state.stoppedTokenFingerprint !== null && !stopped) {
        // Another token: Martin replaced the one Meta refused (3.6, item 4).
        await db
          .update(pagePostingState)
          .set({ stoppedTokenFingerprint: null, stoppedAt: null, updatedAt: now })
          .where(eq(pagePostingState.id, 1));
        logger.info("posting on PuffinRide's pages resumes with a new token");
      }

      const stepOf = (row: Row, ride: RideNow | undefined, storiesInLastDay: number) =>
        pagePostStep(
          {
            network: networkOf(row),
            status: row.status as PagePostStatus,
            dueAt: row.dueAt,
            nextTryAt: row.nextTryAt,
            wordsHash: row.wordsHash,
          },
          ride?.ride ?? null,
          now,
          { switchOn: on.has(networkOf(row)), storiesInLastDay, wordsHash: ride?.wordsHash ?? "" },
        );

      const recordPosted = async (
        tx: Transaction,
        row: Row,
        post: PagePost | { id: string },
        ride: RideNow,
      ) => {
        await tx
          .update(pagePosts)
          .set({
            status: "posted",
            metaId: post.id,
            metaLink: "link" in post ? post.link : null,
            postedAt: now,
            wordsHash: ride.wordsHash,
            ...settled,
            updatedAt: now,
          })
          .where(eq(pagePosts.id, row.id));
      };

      /**
       * A Facebook post that ended without going up, after a try whose
       * answer may have been lost: Meta may have put it up after all. Found,
       * it is tracked as posted, so the steps change or remove it; one the
       * driver had turned off is taken off for good (Review Focus 3).
       */
      async function lookForLostPosts() {
        const lost = and(
          eq(pagePosts.network, "facebook"),
          inArray(pagePosts.status, ["cancelled", "skipped", "given_up"]),
          gt(pagePosts.attempts, 0),
          isNotNull(pagePosts.tripId),
          or(isNull(pagePosts.nextTryAt), lte(pagePosts.nextTryAt, now)),
        );
        const rows = await db.select({ id: pagePosts.id }).from(pagePosts).where(lost);
        for (const { id } of rows) {
          await db.transaction(async (tx) => {
            const [row] = await tx
              .select()
              .from(pagePosts)
              .where(and(eq(pagePosts.id, id), lost))
              .for("update", { skipLocked: true });
            if (row === undefined || row.tripId === null) return;
            try {
              const found = await publisher.findPagePost(tripLink(row.tripId));
              if (found === null) {
                // Not up: nothing more to look for.
                await tx
                  .update(pagePosts)
                  .set({ attempts: 0, nextTryAt: null, updatedAt: now })
                  .where(eq(pagePosts.id, row.id));
                return;
              }
              await tx
                .update(pagePosts)
                .set({
                  status: "posted",
                  metaId: found.id,
                  metaLink: found.link,
                  postedAt: now,
                  // Its words are not known: the steps make them the ride's now.
                  wordsHash: null,
                  ...settled,
                  updatedAt: now,
                })
                .where(eq(pagePosts.id, row.id));
              logger.warn({ network: "facebook" }, "found a post whose answer was lost");
              if (row.status === "cancelled") {
                await tx
                  .update(trips)
                  .set({
                    pagesTakenOffAt: sql`coalesce(${trips.pagesTakenOffAt}, ${now.toISOString()}::timestamptz)`,
                    updatedAt: now,
                  })
                  .where(eq(trips.id, row.tripId));
              }
            } catch (error) {
              if (!(error instanceof PagePublishError)) throw error;
              counts.failed += 1;
              await tx
                .update(pagePosts)
                .set({
                  nextTryAt: new Date(now.getTime() + pagePostTimes.removalEveryMinutes * 60_000),
                  lastError: error.summary,
                  updatedAt: now,
                })
                .where(eq(pagePosts.id, row.id));
            }
          });
        }
      }

      /** Does the step, under the row's lock; Meta's refusals are the caller's. */
      async function perform(
        tx: Transaction,
        row: Row,
        ride: RideNow | undefined,
        step: PagePostStep,
      ) {
        const network = networkOf(row);
        const tripId = row.tripId;
        switch (step.kind) {
          case "wait":
          case "none":
            return;
          case "cancel":
          case "skip": {
            // Tries kept: `lookForLostPosts` finds one whose answer was lost.
            await tx
              .update(pagePosts)
              .set({
                status: step.kind === "cancel" ? "cancelled" : "skipped",
                nextTryAt: null,
                updatedAt: now,
              })
              .where(eq(pagePosts.id, row.id));
            if (step.kind === "skip") {
              counts.skipped += 1;
              logger.info(
                { network, reason: step.reason },
                "ride not posted on PuffinRide's pages",
              );
            }
            return;
          }
          case "post": {
            if (tripId === null || ride === undefined) return;
            if (network === "facebook") {
              const link = tripLink(tripId);
              // After a failed try, its post may be up: adopt it (Review Focus 3).
              const found = row.attempts > 0 ? await publisher.findPagePost(link) : null;
              await recordPosted(
                tx,
                row,
                found ?? (await publisher.postToPage(ride.message, link)),
                ride,
              );
            } else {
              await recordPosted(tx, row, await publisher.postStory(storyPicture(tripId)), ride);
              stories = (stories ?? 0) + 1;
            }
            await tx
              .update(pagePostingState)
              .set({
                ...(network === "facebook"
                  ? { lastPostedFacebookAt: now }
                  : { lastPostedInstagramAt: now }),
                updatedAt: now,
              })
              .where(eq(pagePostingState.id, 1));
            counts.posted += 1;
            return;
          }
          case "change": {
            if (row.metaId === null || ride === undefined) return;
            await publisher.changePagePost(row.metaId, ride.message);
            await tx
              .update(pagePosts)
              .set({ wordsHash: ride.wordsHash, ...settled, updatedAt: now })
              .where(eq(pagePosts.id, row.id));
            counts.changed += 1;
            return;
          }
          case "remove": {
            if (row.metaId !== null) await publisher.removePagePost(row.metaId);
            await removed(tx, row);
            counts.removed += 1;
            return;
          }
        }
      }

      async function removed(tx: Transaction, row: Row) {
        await tx
          .update(pagePosts)
          .set({ status: "removed", removedAt: now, ...settled, updatedAt: now })
          .where(eq(pagePosts.id, row.id));
      }

      /** Meta refused or did not answer: try again later, give up, or stop (3.6, item 4). */
      async function failed(
        tx: Transaction,
        row: Row,
        ride: RideNow | undefined,
        kind: PagePostStep["kind"],
        error: PagePublishError,
      ) {
        const network = networkOf(row);
        counts.failed += 1;
        await tx
          .update(pagePostingState)
          .set({ lastProblem: `${network} ${error.summary}`, lastProblemAt: now, updatedAt: now })
          .where(eq(pagePostingState.id, 1));
        logger.warn(
          { network, step: kind, error: error.summary },
          "Meta refused a post on PuffinRide's pages",
        );

        // A post someone took off by hand cannot be changed: it is gone.
        if (kind === "change" && error.gone) {
          await removed(tx, row);
          return;
        }
        if (error.tokenInvalid) {
          stopped = true;
          const [stop] = await tx
            .update(pagePostingState)
            .set({ stoppedTokenFingerprint: tokenFingerprint, stoppedAt: now, updatedAt: now })
            .where(
              and(
                eq(pagePostingState.id, 1),
                sql`${pagePostingState.stoppedTokenFingerprint} is distinct from ${tokenFingerprint}`,
              ),
            )
            .returning({ id: pagePostingState.id });
          if (stop !== undefined) {
            logger.error(
              "Meta says the token no longer works: posting on PuffinRide's pages stops",
            );
            captureError(error, { job: "page-posts", network, step: kind });
            // One email to every operator, once a token (3.6, item 4).
            await recordEvents(tx, [{ type: "PagesTokenStopped" }], now);
          }
          // Posts wait for a working token; removals keep being tried (3.5).
          if (kind !== "remove") return;
        }

        const removing = kind === "remove";
        const attempts = row.attempts + 1;
        const next = nextTryAt(attempts, now, removing);
        const lastError = error.summary;
        if (removing) {
          const failingSince = row.failingSince ?? now;
          const handOver = row.handedOverAt === null && handOverDue(failingSince, now);
          await tx
            .update(pagePosts)
            .set({
              attempts,
              nextTryAt: next,
              failingSince,
              lastError,
              ...(handOver ? { handedOverAt: now } : {}),
              updatedAt: now,
            })
            .where(eq(pagePosts.id, row.id));
          if (handOver) {
            logger.warn({ network }, "a Facebook post to remove by hand");
            await recordEvents(tx, [{ type: "PagesHandOver", pagePostId: row.id }], now);
          }
          return;
        }
        // A story that may have gone up is not tried again: an app cannot
        // remove a second one.
        const giveUp = next === null || (network === "instagram" && error.maybeDone);
        if (kind === "change") {
          await tx
            .update(pagePosts)
            .set(
              giveUp
                ? {
                    wordsHash: ride?.wordsHash ?? row.wordsHash,
                    ...settled,
                    lastError,
                    updatedAt: now,
                  }
                : { attempts, nextTryAt: next, lastError, updatedAt: now },
            )
            .where(eq(pagePosts.id, row.id));
        } else {
          await tx
            .update(pagePosts)
            .set({
              ...(giveUp ? { status: "given_up", nextTryAt: null } : { nextTryAt: next }),
              attempts,
              lastError,
              updatedAt: now,
            })
            .where(eq(pagePosts.id, row.id));
        }
        if (giveUp) captureError(error, { job: "page-posts", network, step: kind });
      }

      if (!stopped) await lookForLostPosts();

      const candidates = await db
        .select()
        .from(pagePosts)
        .where(waiting(now))
        .orderBy(asc(pagePosts.dueAt));
      const rides = await ridesOf(
        db,
        [...new Set(candidates.flatMap((row) => (row.tripId === null ? [] : [row.tripId])))],
        now,
      );

      for (const candidate of candidates) {
        const first = stepOf(candidate, rides.get(candidate.tripId ?? ""), 0);
        if (first.kind === "none" || first.kind === "wait") continue;
        if (stopped && first.kind !== "remove") continue;
        await db.transaction(async (tx) => {
          // Taken again under its lock: another server may have done it.
          const [row] = await tx
            .select()
            .from(pagePosts)
            .where(and(eq(pagePosts.id, candidate.id), waiting(now)))
            .for("update", { skipLocked: true });
          if (row === undefined) return;
          const ride =
            row.tripId === null
              ? undefined
              : (await ridesOf(tx, [row.tripId], now)).get(row.tripId);
          let kind: PagePostStep["kind"] = row.status === "posted" ? "remove" : "post";
          try {
            let step = stepOf(row, ride, stories ?? 0);
            if (step.kind === "post" && networkOf(row) === "instagram" && stories === undefined) {
              stories = await publisher.storiesInLastDay();
              step = stepOf(row, ride, stories);
            }
            kind = step.kind;
            if (stopped && kind !== "remove") return;
            await perform(tx, row, ride, step);
          } catch (error) {
            if (!(error instanceof PagePublishError)) throw error;
            await failed(tx, row, ride, kind, error);
          }
        });
      }

      // A story under 24 hours old whose driver took the ride off or is
      // deleting their account: an app cannot remove it, so the operator
      // is asked to, once (3.5).
      const storyLife = new Date(now.getTime() - pagePostTimes.storyLifeHours * 3_600_000);
      const owedStories = await db
        .select({ id: pagePosts.id })
        .from(pagePosts)
        .innerJoin(trips, eq(trips.id, pagePosts.tripId))
        .innerJoin(users, eq(users.id, trips.driverId))
        .where(
          and(
            eq(pagePosts.network, "instagram"),
            eq(pagePosts.status, "posted"),
            isNull(pagePosts.handedOverAt),
            gt(pagePosts.postedAt, storyLife),
            or(isNotNull(trips.pagesTakenOffAt), isNotNull(users.deleteAfter)),
          ),
        );
      for (const story of owedStories) {
        await db.transaction(async (tx) => {
          const [handed] = await tx
            .update(pagePosts)
            .set({ handedOverAt: now, updatedAt: now })
            .where(and(eq(pagePosts.id, story.id), isNull(pagePosts.handedOverAt)))
            .returning({ id: pagePosts.id });
          if (handed === undefined) return;
          await recordEvents(tx, [{ type: "PagesHandOver", pagePostId: handed.id }], now);
        });
      }
      return counts;
    },
  };
}

/** A step done: no tries owed. */
const settled = { attempts: 0, nextTryAt: null, failingSince: null, lastError: null } as const;

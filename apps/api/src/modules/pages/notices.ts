// What the operator's "Remove a post by hand" email says (spec 38, 3.5 and
// 3.6, item 5): the network, the ride's route and day while the trip is
// there, and the Facebook post's address. Never the driver.
import { schema } from "@shareride/db";
import type { PageNetwork } from "@shareride/domain";
import type { Locale } from "@shareride/i18n";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Queryable } from "../bookings/seats.ts";
import { nameOf } from "../meeting-points/service.ts";

const { meetingPoints, pagePosts, trips, tripStops } = schema;

export interface HandOverFacts {
  readonly network: PageNetwork;
  /** The Facebook post's address; null for a story. */
  readonly link: string | null;
  /** The ride's ends and departure; null once the trip's data are gone. */
  readonly ride: {
    readonly from: Readonly<Record<Locale, string>>;
    readonly to: Readonly<Record<Locale, string>>;
    readonly departsAt: Date;
  } | null;
  /** Whether it still needs doing: a Facebook post the job removed since does not. */
  readonly owed: boolean;
}

export async function handOverFactsOf(
  q: Queryable,
  pagePostId: string,
): Promise<HandOverFacts | undefined> {
  const [post] = await q
    .select({
      network: pagePosts.network,
      status: pagePosts.status,
      link: pagePosts.metaLink,
      tripId: pagePosts.tripId,
      departsAt: trips.departsAt,
    })
    .from(pagePosts)
    .leftJoin(trips, eq(trips.id, pagePosts.tripId))
    .where(eq(pagePosts.id, pagePostId));
  if (post === undefined) return undefined;
  const network: PageNetwork = post.network === "instagram" ? "instagram" : "facebook";
  const stops =
    post.tripId === null
      ? []
      : await q
          .select({ nameIs: meetingPoints.nameIs, nameEn: meetingPoints.nameEn })
          .from(tripStops)
          .innerJoin(meetingPoints, eq(meetingPoints.id, tripStops.meetingPointId))
          .where(and(eq(tripStops.tripId, post.tripId), isNull(tripStops.removedAt)))
          .orderBy(asc(tripStops.position));
  const from = stops[0];
  const to = stops.at(-1);
  return {
    network,
    link: network === "facebook" ? post.link : null,
    ride:
      from === undefined || to === undefined || post.departsAt === null
        ? null
        : { from: nameOf(from), to: nameOf(to), departsAt: post.departsAt },
    owed: network === "instagram" || post.status === "posted",
  };
}

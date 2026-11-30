import { schema } from "@shareride/db";
import { seedSampleMeetingPoints } from "@shareride/db/seed";
import type { PageNetwork } from "@shareride/domain";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLogger } from "../../logger.ts";
import {
  createFakePagePublisher,
  metaRefusal,
  type FakePagePublisher,
} from "../../platform/page-publisher-fake.ts";
import { PagePublishError } from "../../platform/page-publisher.ts";
import { startTestApi, testApiOrigin, testWebAppUrl, type TestApi } from "../../testing.ts";
import { choosePages, takeOff } from "./choice.ts";
import { createPagePostingJob } from "./job.ts";
import { publishedRide } from "./testing.ts";

// The job that posts each new ride on PuffinRide's Facebook Page and as an
// Instagram story, changes the Facebook post when the ride changes and
// removes it when the ride goes (spec 38, 3.1, 3.3 to 3.6), with a fake Meta.

let api: TestApi;
let meta: FakePagePublisher;
let switches: PageNetwork[];
let reports: { error: unknown; tags: Readonly<Record<string, string>> }[];

const { pagePosts, pagePostingState, segments, trips, tripStops, users } = schema;
const minute = 60;

function job(tokenFingerprint = "token-a") {
  return createPagePostingJob({
    db: api.connection.db,
    publisher: meta,
    clock: () => api.now(),
    logger: createLogger({ level: "silent" }),
    captureError: (error, tags) => reports.push({ error, tags }),
    links: { webApp: testWebAppUrl, api: testApiOrigin },
    tokenFingerprint,
    switches: () => Promise.resolve(switches),
  });
}

beforeAll(async () => {
  api = await startTestApi({ pagesConfigured: { facebook: true, instagram: true } });
  await seedSampleMeetingPoints(api.connection.db, api.now());
  api.fixSetting("post_rides_facebook", 1);
  api.fixSetting("post_rides_instagram", 1);
});

beforeEach(async () => {
  meta = createFakePagePublisher();
  switches = ["facebook", "instagram"];
  reports = [];
  // Each test sees only its own rides' posts.
  await api.connection.db.delete(pagePosts);
  await api.connection.db.delete(pagePostingState);
});

afterAll(async () => {
  await api.close();
});

const published = (postOnPages?: PageNetwork[]) => publishedRide(api, postOnPages);

/** The trip's posts, Facebook first. */
async function rowsOf(tripId: string) {
  const rows = await api.connection.db
    .select()
    .from(pagePosts)
    .where(eq(pagePosts.tripId, tripId))
    .orderBy(asc(pagePosts.network));
  const facebook = rows.find((row) => row.network === "facebook");
  const instagram = rows.find((row) => row.network === "instagram");
  return { facebook, instagram };
}

async function cancel(tripId: string) {
  await api.connection.db
    .update(trips)
    .set({ status: "cancelled", cancelledAt: api.now(), cancelledBy: "driver" })
    .where(eq(trips.id, tripId));
}

/** Moves the clock to the row's next try. */
async function untilNextTry(tripId: string, network: PageNetwork = "facebook") {
  const row = (await rowsOf(tripId))[network];
  if (row?.nextTryAt === null || row?.nextTryAt === undefined) throw new Error("no next try");
  api.advance(Math.max(0, (row.nextTryAt.getTime() - api.now().getTime()) / 1000));
}

/** Meta's answer lost on the way back: it may have done what it was asked. */
const lostAnswer = () =>
  new PagePublishError("Meta did not answer", { code: null, type: "no_answer", maybeDone: true });

/** Moves the ride an hour later, its stops with it. */
async function moveDeparture(tripId: string) {
  const hour = sql`interval '1 hour'`;
  await api.connection.db
    .update(trips)
    .set({
      departsAt: sql`${trips.departsAt} + ${hour}`,
      arrivesAt: sql`${trips.arrivesAt} + ${hour}`,
    })
    .where(eq(trips.id, tripId));
  await api.connection.db
    .update(tripStops)
    .set({ plannedAt: sql`${tripStops.plannedAt} + ${hour}` })
    .where(eq(tripStops.tripId, tripId));
}

const count = (method: keyof FakePagePublisher) =>
  meta.calls.filter((call) => call === method).length;

describe("posting rides on PuffinRide's pages (spec 38)", () => {
  it("posts a due ride on both networks and records Meta's IDs", async () => {
    const { tripId } = await published();

    api.advance(14 * minute);
    expect(await job().runOnce()).toMatchObject({ posted: 0 });
    expect(meta.calls).toEqual([]);

    api.advance(minute);
    expect(await job().runOnce()).toMatchObject({ posted: 2, failed: 0 });

    const [post] = [...meta.pagePosts.values()];
    expect(post?.link).toBe(`${testWebAppUrl}/trips/${tripId}`);
    expect(post?.message.startsWith("Far í boði: ")).toBe(true);
    expect(post?.message).toContain("Ride on offer: ");
    expect(post?.message).not.toContain("Anna");
    expect(meta.stories).toEqual([
      {
        id: expect.any(String) as unknown,
        imageUrl: `${testApiOrigin}/v1/trips/${tripId}/story.jpg?lang=is`,
      },
    ]);

    const { facebook, instagram } = await rowsOf(tripId);
    expect(facebook).toMatchObject({
      status: "posted",
      metaId: [...meta.pagePosts.keys()][0],
      metaLink: expect.stringMatching(/^https:\/\/www\.facebook\.com\//) as unknown,
      postedAt: api.now(),
      wordsHash: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
    });
    expect(instagram).toMatchObject({
      status: "posted",
      metaId: meta.stories[0]?.id,
      postedAt: api.now(),
    });
    const [state] = await api.connection.db.select().from(pagePostingState);
    expect(state).toMatchObject({
      lastPostedFacebookAt: api.now(),
      lastPostedInstagramAt: api.now(),
    });

    // Once a network: the next runs leave it as it is.
    api.advance(minute);
    expect(await job().runOnce()).toMatchObject({ posted: 0, changed: 0, removed: 0 });
    expect(count("postToPage")).toBe(1);
  });

  it("two runs at once post once", async () => {
    const { tripId } = await published();
    api.advance(15 * minute);
    meta.delayMs = 30;

    await Promise.all([job().runOnce(), job().runOnce()]);

    expect(count("postToPage")).toBe(1);
    expect(meta.stories).toHaveLength(1);
    expect((await rowsOf(tripId)).facebook?.status).toBe("posted");
  });

  it("adopts the post a lost answer made", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    meta.failNext(
      "postToPage",
      new PagePublishError("Meta did not answer", {
        code: null,
        type: "no_answer",
        maybeDone: true,
      }),
      { afterDoing: true },
    );

    expect(await job().runOnce()).toMatchObject({ posted: 0, failed: 1 });
    expect((await rowsOf(tripId)).facebook).toMatchObject({ status: "due", attempts: 1 });

    await untilNextTry(tripId);
    expect(await job().runOnce()).toMatchObject({ posted: 1 });

    expect(count("postToPage")).toBe(1);
    expect(meta.pagePosts.size).toBe(1);
    expect((await rowsOf(tripId)).facebook).toMatchObject({
      status: "posted",
      metaId: [...meta.pagePosts.keys()][0],
      attempts: 0,
      nextTryAt: null,
    });
  });

  it("looks for the post a lost answer made once the driver turned posting off, and removes it", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    meta.failNext("postToPage", lostAnswer(), { afterDoing: true });
    await job().runOnce();
    expect(meta.pagePosts.size).toBe(1);

    await api.connection.db.transaction((tx) => takeOff(tx, tripId, api.now()));
    api.advance(minute);
    await job().runOnce();
    api.advance(minute);
    await job().runOnce();

    expect(meta.pagePosts.size).toBe(0);
    expect((await rowsOf(tripId)).facebook).toMatchObject({ status: "removed" });
    const [trip] = await api.connection.db
      .select({ pagesTakenOffAt: trips.pagesTakenOffAt })
      .from(trips)
      .where(eq(trips.id, tripId));
    // It went up after all: Share this ride says it was taken off.
    expect(trip?.pagesTakenOffAt).toEqual(expect.any(Date));
  });

  it("turned on again after a lost answer, looks for the post before posting", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    meta.failNext("postToPage", lostAnswer(), { afterDoing: true });
    await job().runOnce();

    await api.connection.db.transaction(async (tx) => {
      await takeOff(tx, tripId, api.now());
      await choosePages(tx, tripId, ["facebook"], api.now(), 1);
    });
    api.advance(2 * minute);
    await job().runOnce();

    expect(count("postToPage")).toBe(1);
    expect(meta.pagePosts.size).toBe(1);
    expect((await rowsOf(tripId)).facebook?.status).toBe("posted");
  });

  it("skips a ride with no free seat left when it is due (Review Focus 1)", async () => {
    const full = await published(["facebook"]);
    const oneFree = await published(["facebook"]);
    await api.connection.db
      .update(segments)
      .set({ occupancy: sql`${segments.capacity}` })
      .where(eq(segments.tripId, full.tripId));
    // Full on its first stretch only: a seat is still free further on.
    await api.connection.db
      .update(segments)
      .set({ occupancy: sql`${segments.capacity}` })
      .where(and(eq(segments.tripId, oneFree.tripId), eq(segments.position, 0)));
    api.advance(15 * minute);

    expect(await job().runOnce()).toMatchObject({ posted: 1, skipped: 1 });
    expect((await rowsOf(full.tripId)).facebook?.status).toBe("skipped");
    expect((await rowsOf(oneFree.tripId)).facebook?.status).toBe("posted");
  });

  it("removes the Facebook post when its driver is suspended or is deleting their account", async () => {
    const suspended = await published(["facebook"]);
    const deleting = await published(["facebook"]);
    api.advance(15 * minute);
    await job().runOnce();
    expect(meta.pagePosts.size).toBe(2);

    await api.connection.db
      .update(users)
      .set({ status: "suspended", suspendedUntil: null })
      .where(eq(users.id, suspended.userId));
    await api.connection.db
      .update(users)
      .set({ deleteAfter: new Date(api.now().getTime() + 30 * 24 * 3600 * 1000) })
      .where(eq(users.id, deleting.userId));
    api.advance(minute);

    expect(await job().runOnce()).toMatchObject({ removed: 2 });
    expect(meta.pagePosts.size).toBe(0);
  });

  it("keeps a post Meta refused a change of with code 100, unless Meta says it is gone", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    await job().runOnce();
    await moveDeparture(tripId);
    meta.failNext("changePagePost", metaRefusal(100));
    api.advance(minute);

    expect(await job().runOnce()).toMatchObject({ changed: 0, failed: 1 });
    expect((await rowsOf(tripId)).facebook).toMatchObject({ status: "posted", attempts: 1 });

    // Still tracked: the ride's cancelling removes it.
    await cancel(tripId);
    await untilNextTry(tripId);
    expect(await job().runOnce()).toMatchObject({ removed: 1 });
    expect(meta.pagePosts.size).toBe(0);
  });

  it("changes the Facebook post when the departure moves", async () => {
    const { tripId } = await published();
    api.advance(15 * minute);
    await job().runOnce();
    const before = [...meta.pagePosts.values()][0]?.message ?? "";
    expect(before).toContain("09:00");

    const hour = sql`interval '1 hour'`;
    await api.connection.db
      .update(trips)
      .set({
        departsAt: sql`${trips.departsAt} + ${hour}`,
        arrivesAt: sql`${trips.arrivesAt} + ${hour}`,
      })
      .where(eq(trips.id, tripId));
    await api.connection.db
      .update(tripStops)
      .set({ plannedAt: sql`${tripStops.plannedAt} + ${hour}` })
      .where(eq(tripStops.tripId, tripId));
    api.advance(minute);

    expect(await job().runOnce()).toMatchObject({ changed: 1 });
    expect([...meta.pagePosts.values()][0]?.message).toContain("10:00");
    // The story cannot be changed; it ends within 24 hours.
    expect(meta.stories).toHaveLength(1);

    api.advance(minute);
    expect(await job().runOnce()).toMatchObject({ changed: 0 });
    expect(count("changePagePost")).toBe(1);
  });

  it("removes the Facebook post when the ride is cancelled, leaves, or is taken off", async () => {
    const cancelled = await published();
    const takenOff = await published();
    const leaving = await published();
    api.advance(15 * minute);
    await job().runOnce();
    expect(meta.pagePosts.size).toBe(3);

    await cancel(cancelled.tripId);
    await api.connection.db.transaction((tx) => takeOff(tx, takenOff.tripId, api.now()));
    api.advance(minute);
    expect(await job().runOnce()).toMatchObject({ removed: 2 });
    expect(meta.pagePosts.size).toBe(1);

    const [trip] = await api.connection.db
      .select({ departsAt: trips.departsAt })
      .from(trips)
      .where(eq(trips.id, leaving.tripId));
    api.advance(((trip?.departsAt?.getTime() ?? 0) - api.now().getTime()) / 1000);
    expect(await job().runOnce()).toMatchObject({ removed: 1 });
    expect(meta.pagePosts.size).toBe(0);

    for (const { tripId } of [cancelled, takenOff, leaving]) {
      const { facebook, instagram } = await rowsOf(tripId);
      expect(facebook).toMatchObject({ status: "removed", removedAt: expect.any(Date) as unknown });
      // A story cannot be removed by an app: it stays as posted.
      expect(instagram?.status).toBe("posted");
    }
    expect(count("postStory")).toBe(3);
  });

  it("removes a post whose ride was cancelled as it went up", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    meta.duringNext("postToPage", () => cancel(tripId));

    expect(await job().runOnce()).toMatchObject({ posted: 1 });
    expect(meta.pagePosts.size).toBe(1);

    api.advance(minute);
    expect(await job().runOnce()).toMatchObject({ removed: 1 });
    expect(meta.pagePosts.size).toBe(0);
  });

  it("tries again after 1, 5, 30 and 120 minutes, then gives up and reports once", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    for (let failures = 0; failures < 5; failures += 1) {
      meta.failNext("postToPage", metaRefusal(368));
    }

    await job().runOnce();
    for (const wait of [1, 5, 30, 120]) {
      const row = (await rowsOf(tripId)).facebook;
      expect(row?.nextTryAt?.getTime()).toBe(api.now().getTime() + wait * 60_000);
      // Not before its time.
      api.advance(wait * minute - 1);
      await job().runOnce();
      api.advance(1);
      await job().runOnce();
    }

    expect(count("postToPage")).toBe(5);
    expect((await rowsOf(tripId)).facebook).toMatchObject({
      status: "given_up",
      lastError: "368/OAuthException",
    });
    expect(reports).toHaveLength(1);
    expect(reports[0]?.tags).toMatchObject({ job: "page-posts", network: "facebook" });

    api.advance(180 * minute);
    await job().runOnce();
    expect(count("postToPage")).toBe(5);
    expect(reports).toHaveLength(1);
    const [state] = await api.connection.db.select().from(pagePostingState);
    expect(state).toMatchObject({ lastProblem: "facebook 368/OAuthException" });
  });

  it("keeps trying a removal, and hands it over after 24 hours", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    await job().runOnce();
    await cancel(tripId);
    for (let failures = 0; failures < 40; failures += 1) {
      meta.failNext("removePagePost", metaRefusal(2, { maybeDone: true }));
    }

    api.advance(minute);
    await job().runOnce();
    const failingSince = (await rowsOf(tripId)).facebook?.failingSince;
    expect(failingSince).toEqual(api.now());

    let tries = 1;
    while (api.now().getTime() - (failingSince?.getTime() ?? 0) < 24 * 3600 * 1000) {
      expect((await rowsOf(tripId)).facebook?.handedOverAt).toBeNull();
      await untilNextTry(tripId);
      await job().runOnce();
      tries += 1;
    }
    // 1, 5, 30 and 120 minutes, then once an hour.
    expect(tries).toBeGreaterThanOrEqual(24);
    const handedOver = (await rowsOf(tripId)).facebook?.handedOverAt;
    expect(handedOver).toEqual(api.now());

    // Still tried, and handed over once.
    await untilNextTry(tripId);
    await job().runOnce();
    expect((await rowsOf(tripId)).facebook?.handedOverAt).toEqual(handedOver);

    // Once the failures queued run out, Meta takes it.
    while ((await rowsOf(tripId)).facebook?.status === "posted") {
      await untilNextTry(tripId);
      await job().runOnce();
    }
    expect((await rowsOf(tripId)).facebook?.status).toBe("removed");
  });

  it("stops on error 190 and reports once", async () => {
    const first = await published(["facebook"]);
    const second = await published(["facebook"]);
    api.advance(15 * minute);
    meta.failNext("postToPage", metaRefusal(190));

    expect(await job().runOnce()).toMatchObject({ posted: 0, failed: 1 });
    expect(count("postToPage")).toBe(1);
    const [state] = await api.connection.db.select().from(pagePostingState);
    expect(state).toMatchObject({
      stoppedTokenFingerprint: "token-a",
      stoppedAt: api.now(),
      lastProblem: "facebook 190/OAuthException",
    });
    expect(reports).toHaveLength(1);

    api.advance(5 * minute);
    expect(await job().runOnce()).toMatchObject({ posted: 0 });
    expect(count("postToPage")).toBe(1);
    expect(reports).toHaveLength(1);
    // The post is not given up: it waits for a working token.
    expect((await rowsOf(first.tripId)).facebook?.status).toBe("due");
    expect((await rowsOf(second.tripId)).facebook?.status).toBe("due");
  });

  it("resumes once the token changes", async () => {
    const { tripId } = await published(["facebook"]);
    api.advance(15 * minute);
    meta.failNext("postToPage", metaRefusal(190));
    await job("token-a").runOnce();

    api.advance(minute);
    expect(await job("token-b").runOnce()).toMatchObject({ posted: 1 });
    expect((await rowsOf(tripId)).facebook?.status).toBe("posted");
    const [state] = await api.connection.db.select().from(pagePostingState);
    expect(state).toMatchObject({ stoppedTokenFingerprint: null, stoppedAt: null });
  });

  it("skips the story past 40 in 24 hours, still posts on Facebook", async () => {
    const { tripId } = await published();
    api.advance(15 * minute);
    meta.earlierStories = 40;

    expect(await job().runOnce()).toMatchObject({ posted: 1, skipped: 1 });
    const { facebook, instagram } = await rowsOf(tripId);
    expect(facebook?.status).toBe("posted");
    expect(instagram?.status).toBe("skipped");
    expect(meta.stories).toEqual([]);
  });

  it("posts nothing with both switches off", async () => {
    const { tripId } = await published();
    switches = [];
    api.advance(15 * minute);

    expect(await job().runOnce()).toMatchObject({ posted: 0, skipped: 2 });
    expect(meta.calls).toEqual([]);
    const { facebook, instagram } = await rowsOf(tripId);
    expect(facebook?.status).toBe("skipped");
    expect(instagram?.status).toBe("skipped");
  });
});

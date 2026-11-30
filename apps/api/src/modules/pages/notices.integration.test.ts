import { schema } from "@shareride/db";
import { seedSampleMeetingPoints } from "@shareride/db/seed";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLogger } from "../../logger.ts";
import { createFakeEmailSender, type FakeEmailSender } from "../../platform/email.ts";
import {
  createFakePagePublisher,
  metaRefusal,
  type FakePagePublisher,
} from "../../platform/page-publisher-fake.ts";
import { createFakePushSender } from "../../platform/push.ts";
import { startTestApi, testApiOrigin, testWebAppUrl, type TestApi } from "../../testing.ts";
import { createNotificationWorker } from "../notifications/worker.ts";
import { takeOff } from "./choice.ts";
import { createPagePostingJob } from "./job.ts";
import { operatorWithEmail, publishedRide } from "./testing.ts";

// Telling the operator (spec 38, 3.5 and 3.6, item 5): Meta refused the
// token, a Facebook post that would not go for 24 hours, and a story whose
// driver took the ride off. By email, in English (the console's language),
// to every operator with the console role, never with the driver's name.

let api: TestApi;
let meta: FakePagePublisher;
let email: FakeEmailSender;

const { pagePosts, pagePostingState, trips, users } = schema;
const minute = 60;
const steps =
  "https://github.com/safarcikm/ShareRide/blob/main/docs/operations/production.md#replace-the-token";

const job = (tokenFingerprint = "token-a") =>
  createPagePostingJob({
    db: api.connection.db,
    publisher: meta,
    clock: () => api.now(),
    logger: createLogger({ level: "silent" }),
    captureError: () => undefined,
    links: { webApp: testWebAppUrl, api: testApiOrigin },
    tokenFingerprint,
    switches: () => Promise.resolve(["facebook", "instagram"]),
  });

const worker = () =>
  createNotificationWorker({
    db: api.connection.db,
    clock: () => api.now(),
    push: createFakePushSender(),
    email: { sender: email, webAppUrl: testWebAppUrl },
  });

beforeAll(async () => {
  api = await startTestApi({ pagesConfigured: { facebook: true, instagram: true } });
  await seedSampleMeetingPoints(api.connection.db, api.now());
  api.fixSetting("post_rides_facebook", 1);
  api.fixSetting("post_rides_instagram", 1);
});

beforeEach(async () => {
  meta = createFakePagePublisher();
  email = createFakeEmailSender();
  await api.connection.db.delete(pagePosts);
  await api.connection.db.delete(pagePostingState);
  // Only this test's operators.
  await api.connection.db
    .update(users)
    .set({ roles: [] })
    .where(sql`${users.roles} <> '{}'::text[]`);
});

afterAll(async () => {
  await api.close();
});

const sentTo = (address: string) => email.sent.filter((message) => message.to === address);

/** Moves the clock to the Facebook row's next try. */
async function untilNextTry(tripId: string) {
  const [row] = await api.connection.db
    .select({ nextTryAt: pagePosts.nextTryAt })
    .from(pagePosts)
    .where(eq(pagePosts.tripId, tripId))
    .orderBy(asc(pagePosts.network));
  if (row?.nextTryAt === null || row?.nextTryAt === undefined) throw new Error("no next try");
  api.advance(Math.max(0, (row.nextTryAt.getTime() - api.now().getTime()) / 1000));
}

describe("telling the operator about posts on PuffinRide's pages (spec 38, 3.6)", () => {
  it("emails every operator once when Meta refuses the token, in English", async () => {
    const olga = await operatorWithEmail(api, "en");
    const ivar = await operatorWithEmail(api, "is");
    await publishedRide(api, ["facebook"]);
    await publishedRide(api, ["facebook"]);
    api.advance(15 * minute);
    meta.failNext("postToPage", metaRefusal(190));

    await job().runOnce();
    await worker().runOnce();

    for (const operator of [olga, ivar]) {
      const [message] = sentTo(operator.email);
      expect(message?.subject).toBe("PuffinRide can't post on Facebook and Instagram");
      expect(message?.text).toContain(
        "Meta says the Page's token no longer works, so PuffinRide has stopped posting new rides on its Facebook Page and Instagram.",
      );
      expect(message?.text).toContain(`See the steps: ${steps}`);
    }

    // Once for this token, however many runs follow.
    api.advance(5 * minute);
    await job().runOnce();
    await worker().runOnce();
    expect(sentTo(olga.email)).toHaveLength(1);

    // A new token Meta refuses too: one more email.
    meta.failNext("postToPage", metaRefusal(190));
    await job("token-b").runOnce();
    await worker().runOnce();
    expect(sentTo(olga.email)).toHaveLength(2);
  });

  it("asks every operator to remove a Facebook post by hand after 24 hours of failing", async () => {
    const olga = await operatorWithEmail(api);
    const { tripId } = await publishedRide(api, ["facebook"]);
    api.advance(15 * minute);
    await job().runOnce();
    const [post] = await api.connection.db
      .select({ metaLink: pagePosts.metaLink })
      .from(pagePosts)
      .where(eq(pagePosts.tripId, tripId));
    await api.connection.db
      .update(trips)
      .set({ status: "cancelled", cancelledAt: api.now(), cancelledBy: "driver" })
      .where(eq(trips.id, tripId));
    for (let failures = 0; failures < 40; failures += 1) {
      meta.failNext("removePagePost", metaRefusal(2));
    }
    api.advance(minute);
    await job().runOnce();
    const started = api.now().getTime();
    while (api.now().getTime() - started < 25 * 3600 * 1000) {
      await untilNextTry(tripId);
      await job().runOnce();
    }
    await worker().runOnce();

    const messages = sentTo(olga.email);
    expect(messages.map((message) => message.subject)).toEqual(["Remove a post by hand"]);
    const text = messages[0]?.text ?? "";
    expect(text).toContain(
      "PuffinRide has tried for 24 hours to remove its Facebook post of this ride, and Meta has not taken it. Please remove it on the Page.",
    );
    expect(text).toContain("The ride: BSÍ bus terminal → Hof bus stop, Akureyri,");
    expect(text).toContain(`Open the post: ${post?.metaLink ?? ""}`);
    expect(text).not.toContain("Anna");
  });

  it("asks to remove a story by hand when its driver takes the ride off within 24 hours", async () => {
    const olga = await operatorWithEmail(api);
    const takenOff = await publishedRide(api, ["instagram"]);
    const deleting = await publishedRide(api, ["instagram"]);
    const late = await publishedRide(api, ["instagram"]);
    api.advance(15 * minute);
    await job().runOnce();
    expect(meta.stories).toHaveLength(3);

    await api.connection.db.transaction((tx) => takeOff(tx, takenOff.tripId, api.now()));
    await api.connection.db
      .update(users)
      .set({ deleteAfter: new Date(api.now().getTime() + 30 * 24 * 3600 * 1000) })
      .where(eq(users.id, deleting.userId));
    api.advance(minute);
    await job().runOnce();
    await job().runOnce();

    // A story more than 24 hours old has ended by itself: nothing to do.
    api.advance(24 * 60 * minute);
    await api.connection.db.transaction((tx) => takeOff(tx, late.tripId, api.now()));
    await job().runOnce();
    await worker().runOnce();

    const messages = sentTo(olga.email);
    expect(messages.map((message) => message.subject)).toEqual([
      "Remove a post by hand",
      "Remove a post by hand",
    ]);
    for (const message of messages) {
      expect(message.text).toContain(
        "The driver of this ride no longer wants it on PuffinRide's pages, and an app cannot remove an Instagram story. Please remove the story in Instagram. It ends by itself 24 hours after it went up.",
      );
      expect(message.text).toContain("Open Instagram: https://www.instagram.com/puffinride.is/");
      expect(message.text).not.toContain("Anna");
    }
  });
});

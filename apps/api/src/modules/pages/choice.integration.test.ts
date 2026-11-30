import {
  addVehicleRoute,
  createTripRoute,
  declareLicenceRoute,
  myTripRoute,
  pagesTripRoute,
  publishTripRoute,
  refreshRoute,
} from "@shareride/contracts";
import { schema } from "@shareride/db";
import { sampleId, seedSampleMeetingPoints } from "@shareride/db/seed";
import { pagePostTimes, type PageNetwork } from "@shareride/domain";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi, type TestApi } from "../../testing.ts";
import { givePhoto } from "../account/testing.ts";

// The driver's choice of PuffinRide's Facebook Page and Instagram (spec 38,
// 3.2): the box on Check and publish, Share this ride's switch, and where
// the ride stands, `myTrip.pages`. Both networks are set up on this server.

let api: TestApi;

const id = (key: string) => sampleId(`point:${key}`);
const minutes = (count: number) => count * 60 * 1000;
const route = [id("bsi"), id("borgarnes"), id("akureyri")];

beforeAll(async () => {
  api = await startTestApi({ pagesConfigured: { facebook: true, instagram: true } });
  await seedSampleMeetingPoints(api.connection.db, api.now());
});

beforeEach(() => {
  api.fixSetting("post_rides_facebook", 1);
  api.fixSetting("post_rides_instagram", 1);
});

afterAll(async () => {
  await api.close();
});

interface Driver {
  accessToken: string;
  refreshToken: string;
}

/** Moves the clock on and gives the driver a new access token, as the app would get one. */
async function later(seconds: number, driver: Driver) {
  api.advance(seconds);
  const result = await api.client.call(refreshRoute, {
    body: { refreshToken: driver.refreshToken },
  });
  if (!result.ok) throw new Error(result.error.code);
  driver.accessToken = result.data.accessToken;
  driver.refreshToken = result.data.refreshToken ?? "";
}

/** A driver ready to publish: account finished, a photo, a car, the licence declared. */
async function newDriver(): Promise<Driver> {
  const signedIn = await api.signIn(api.newPhoneNumber());
  const { accessToken, userId } = signedIn;
  const { db } = api.connection;
  await db
    .update(schema.users)
    .set({ firstName: "Anna", ageConfirmedAt: api.now() })
    .where(eq(schema.users.id, userId));
  const documents = await db.select().from(schema.legalDocuments);
  await db.insert(schema.legalAcceptances).values(
    documents.map((document) => ({
      userId,
      documentId: document.id,
      version: document.version,
      locale: "en",
      acceptedAt: api.now(),
    })),
  );
  const car = await api.client.call(addVehicleRoute, {
    accessToken,
    body: { make: "Toyota", model: "Yaris", colour: "white", registration: null },
  });
  if (!car.ok) throw new Error(car.error.code);
  await api.client.call(declareLicenceRoute, { accessToken, body: { declared: true } });
  await givePhoto(api, userId);
  return { accessToken, refreshToken: signedIn.refreshToken };
}

/** Tomorrow at a time of day, in UTC (which is Iceland time). */
function tomorrowAt(time: string): string {
  const day = new Date(api.now().getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  return `${day}T${time}:00.000Z`;
}

/** A published trip of a new driver's, tomorrow morning, with the box as given. */
async function published(postOnPages?: PageNetwork[]) {
  const driver = await newDriver();
  const { accessToken } = driver;
  const created = await api.client.call(createTripRoute, {
    accessToken,
    body: { stops: route, departure: tomorrowAt("09:00") },
  });
  if (!created.ok) throw new Error(created.error.code);
  const done = await api.client.call(publishTripRoute, {
    accessToken,
    params: { id: created.data.id },
    body: postOnPages === undefined ? {} : { postOnPages },
  });
  if (!done.ok) throw new Error(done.error.code);
  return { driver, trip: done.data };
}

function rowsOf(tripId: string) {
  return api.connection.db
    .select()
    .from(schema.pagePosts)
    .where(eq(schema.pagePosts.tripId, tripId))
    .orderBy(asc(schema.pagePosts.network));
}

async function tripRow(tripId: string) {
  const [row] = await api.connection.db
    .select()
    .from(schema.trips)
    .where(eq(schema.trips.id, tripId));
  if (row === undefined) throw new Error("No trip.");
  return row;
}

function setPages(accessToken: string, tripId: string, post: boolean) {
  return api.client.call(pagesTripRoute, { accessToken, params: { id: tripId }, body: { post } });
}

async function pagesOf(accessToken: string, tripId: string) {
  const trip = await api.client.call(myTripRoute, { accessToken, params: { id: tripId } });
  if (!trip.ok) throw new Error(trip.error.code);
  return trip.data.pages;
}

/** As the job leaves a ride it posted on both networks. */
async function postedOnBoth(tripId: string) {
  await api.connection.db
    .update(schema.pagePosts)
    .set({ status: "posted", postedAt: api.now(), metaId: "111_222" })
    .where(eq(schema.pagePosts.tripId, tripId));
  await api.connection.db
    .update(schema.pagePosts)
    .set({ metaLink: "https://www.facebook.com/111/posts/222" })
    .where(and(eq(schema.pagePosts.tripId, tripId), eq(schema.pagePosts.network, "facebook")));
}

describe("the box on Check and publish (spec 38, 3.2, items 1 to 3)", () => {
  it("publishing with both networks makes two due rows 15 minutes on", async () => {
    const { trip } = await published(["facebook", "instagram"]);
    const dueAt = new Date(api.now().getTime() + minutes(pagePostTimes.delayMinutes));

    expect(trip.pages).toEqual({
      state: "due",
      networks: ["facebook", "instagram"],
      at: dueAt.toISOString(),
      facebookLink: null,
    });
    const rows = await rowsOf(trip.id);
    expect(rows.map((row) => [row.network, row.status, row.dueAt])).toEqual([
      ["facebook", "due", dueAt],
      ["instagram", "due", dueAt],
    ]);
    expect((await tripRow(trip.id)).postOnPages).toEqual(["facebook", "instagram"]);
  });

  it('publishing from an older app (no field) makes none and state "off"', async () => {
    const { trip } = await published();

    expect(trip.pages).toEqual({
      state: "off",
      networks: ["facebook", "instagram"],
      at: null,
      facebookLink: null,
    });
    expect(await rowsOf(trip.id)).toEqual([]);
    expect((await tripRow(trip.id)).postOnPages).toEqual([]);
  });

  it("a network whose switch is off is dropped", async () => {
    api.fixSetting("post_rides_instagram", 0);
    const { trip } = await published(["facebook", "instagram"]);

    expect(trip.pages).toMatchObject({ state: "due", networks: ["facebook"] });
    expect((await rowsOf(trip.id)).map((row) => row.network)).toEqual(["facebook"]);
    expect((await tripRow(trip.id)).postOnPages).toEqual(["facebook"]);
  });
});

describe("Share this ride's switch (spec 38, 3.2, items 4 and 5)", () => {
  it("turning it off before due cancels the rows, on again puts them back", async () => {
    const { driver, trip } = await published(["facebook", "instagram"]);
    const { accessToken } = driver;
    const dueAt = new Date(api.now().getTime() + minutes(pagePostTimes.delayMinutes));
    api.advance(5 * 60);

    const off = await setPages(accessToken, trip.id, false);
    expect(off).toMatchObject({ status: 200, data: { pages: { state: "off" } } });
    expect((await rowsOf(trip.id)).map((row) => row.status)).toEqual(["cancelled", "cancelled"]);
    expect((await tripRow(trip.id)).postOnPages).toEqual([]);

    const on = await setPages(accessToken, trip.id, true);
    expect(on).toMatchObject({
      status: 200,
      data: {
        pages: { state: "due", networks: ["facebook", "instagram"], at: dueAt.toISOString() },
      },
    });
    expect((await rowsOf(trip.id)).map((row) => [row.status, row.dueAt])).toEqual([
      ["due", dueAt],
      ["due", dueAt],
    ]);
    expect((await tripRow(trip.id)).postOnPages).toEqual(["facebook", "instagram"]);
  });

  it("turning it on for an unticked ride makes rows due a minute later", async () => {
    const { driver, trip } = await published();
    await later(20 * 60, driver);
    const { accessToken } = driver;
    const dueAt = new Date(api.now().getTime() + minutes(pagePostTimes.laterMinutes));

    const on = await setPages(accessToken, trip.id, true);

    expect(on).toMatchObject({
      status: 200,
      data: { pages: { state: "due", at: dueAt.toISOString() } },
    });
    expect((await rowsOf(trip.id)).map((row) => [row.network, row.status, row.dueAt])).toEqual([
      ["facebook", "due", dueAt],
      ["instagram", "due", dueAt],
    ]);
    // Asked again, the same.
    expect(await setPages(accessToken, trip.id, true)).toMatchObject({
      status: 200,
      data: { pages: { state: "due", at: dueAt.toISOString() } },
    });
  });

  it("turning it off after posting sets taken off, and on again is refused with pages_not_changeable", async () => {
    const { driver, trip } = await published(["facebook", "instagram"]);
    await later(15 * 60, driver);
    const { accessToken } = driver;
    await postedOnBoth(trip.id);
    expect(await pagesOf(accessToken, trip.id)).toEqual({
      state: "posted",
      networks: ["facebook", "instagram"],
      at: api.now().toISOString(),
      facebookLink: "https://www.facebook.com/111/posts/222",
    });
    api.advance(60);

    const off = await setPages(accessToken, trip.id, false);

    expect(off).toMatchObject({
      status: 200,
      data: {
        pages: {
          state: "taken_off",
          networks: ["facebook", "instagram"],
          at: null,
          facebookLink: null,
        },
      },
    });
    const row = await tripRow(trip.id);
    expect(row.pagesTakenOffAt).toEqual(api.now());
    expect(row.postOnPages).toEqual([]);
    // The job removes the Facebook post; the story ends by itself.
    expect((await rowsOf(trip.id)).map((post) => post.status)).toEqual(["posted", "posted"]);
    expect(await setPages(accessToken, trip.id, true)).toMatchObject({
      status: 409,
      error: { code: "pages_not_changeable" },
    });
    // Off again changes nothing.
    expect(await setPages(accessToken, trip.id, false)).toMatchObject({
      status: 200,
      data: { pages: { state: "taken_off" } },
    });
  });

  it("on is refused under 2 hours from leaving", async () => {
    const { driver, trip } = await published();
    const departsAt = new Date(trip.departsAt ?? "");
    const tooLate = departsAt.getTime() - minutes(pagePostTimes.leadHours * 60) + 1000;
    await later((tooLate - api.now().getTime()) / 1000, driver);
    const { accessToken } = driver;

    expect(await pagesOf(accessToken, trip.id)).toMatchObject({ state: "none" });
    expect(await setPages(accessToken, trip.id, true)).toMatchObject({
      status: 409,
      error: { code: "pages_not_changeable" },
    });
    expect(await rowsOf(trip.id)).toEqual([]);
  });

  it("refuses another driver's trip", async () => {
    const { trip } = await published();
    const other = await newDriver();

    expect(await setPages(other.accessToken, trip.id, true)).toMatchObject({
      status: 404,
      error: { code: "not_found" },
    });
  });

  it('pages.state is "none" when both switches are off or the posts were given up or skipped', async () => {
    const { driver, trip } = await published(["facebook", "instagram"]);
    const { accessToken } = driver;
    api.fixSetting("post_rides_facebook", 0);
    api.fixSetting("post_rides_instagram", 0);
    expect(await pagesOf(accessToken, trip.id)).toEqual({
      state: "none",
      networks: [],
      at: null,
      facebookLink: null,
    });

    api.fixSetting("post_rides_facebook", 1);
    api.fixSetting("post_rides_instagram", 1);
    await api.connection.db
      .update(schema.pagePosts)
      .set({ status: "given_up" })
      .where(eq(schema.pagePosts.tripId, trip.id));
    await api.connection.db
      .update(schema.pagePosts)
      .set({ status: "skipped" })
      .where(and(eq(schema.pagePosts.tripId, trip.id), eq(schema.pagePosts.network, "instagram")));
    expect(await pagesOf(accessToken, trip.id)).toMatchObject({ state: "none" });
    expect(await setPages(accessToken, trip.id, true)).toMatchObject({
      status: 409,
      error: { code: "pages_not_changeable" },
    });
  });

  // The driver can object at any time (spec 38, 7): a ride that is up
  // keeps its part while the operator's switches are off.
  it("keeps a posted ride's part while both switches are off, so it can be taken off", async () => {
    const { driver, trip } = await published(["facebook", "instagram"]);
    await later(15 * 60, driver);
    const { accessToken } = driver;
    await postedOnBoth(trip.id);
    api.fixSetting("post_rides_facebook", 0);
    api.fixSetting("post_rides_instagram", 0);

    expect(await pagesOf(accessToken, trip.id)).toMatchObject({ state: "posted" });
    expect(await setPages(accessToken, trip.id, false)).toMatchObject({
      status: 200,
      data: { pages: { state: "taken_off" } },
    });
  });
});

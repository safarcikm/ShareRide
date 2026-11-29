import type { MyTrip, TripPages } from "@shareride/contracts";
import type { PageNetwork } from "@shareride/domain";
import { fireEvent, screen } from "expo-router/testing-library";
import { Linking } from "react-native";
import { completeMe, renderApp } from "@/testing/app";
import type * as TestApp from "@/testing/app";
import { driverApi, northMyTrip } from "@/testing/bookings";
import { failure, ok, type FakeClient } from "@/testing/fake-client";
import { plannedDraft, tripsApi } from "@/testing/trips";

jest.mock("@/auth/api", () => jest.requireActual<typeof TestApp>("@/testing/app").mockApiModule);
jest.mock("@/auth/token-store", () => {
  return jest.requireActual<typeof TestApp>("@/testing/app").mockTokenStoreModule;
});
jest.mock("expo-localization", () => ({ getLocales: () => [{ languageTag: "en-GB" }] }));
jest.mock("@/lib/preferences", () => ({
  readPreference: jest.fn(() => Promise.resolve(null)),
  writePreference: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/lib/app-data", () => ({
  readAppData: jest.fn(() => Promise.resolve(null)),
  writeAppData: jest.fn(() => Promise.resolve()),
}));
// Saturday 14 November 2026, noon in Iceland.
jest.mock("@/lib/clock", () => ({ now: () => new Date("2026-11-14T12:00:00Z") }));
jest.mock("@/lib/share", () => ({
  shareLink: jest.fn(() => Promise.resolve("copied")),
  canShareWindow: () => true,
  canCopy: () => true,
  copyText: jest.fn(() => Promise.resolve("copied")),
  pictureSharing: () => "none",
}));

// The posts on PuffinRide's own Facebook Page and Instagram, in the app
// (spec 38, 3.2): the box on Check and publish, and the part on Share
// this ride.

const hint =
  "Only the route, the day and the time, with a link. Never your name, photo, car or price.";

/** Opens Check and publish of a planned draft, with these console switches on. */
async function review(pageNetworks: readonly PageNetwork[]) {
  const draft = plannedDraft();
  const app = await renderApp(`/drive/trips/${draft.id}/review`, {
    me: completeMe,
    setUp: (client) => {
      tripsApi(client, [draft]);
      client.answer("/v1/config", () =>
        ok(200, {
          beta: false,
          paused: [],
          maxSeats: 8,
          freeCancellationMinutes: 15,
          maxMoveMinutes: 120,
          reliabilityMonths: 12,
          signInProviders: [],
          emailSignIn: true,
          festiveDays: true,
          pageNetworks,
        }),
      );
      client.answer("/v1/me/bookings", () => ok(200, { bookings: [] }));
      client.answer("/v1/me/trips/{id}/bookings", () =>
        ok(200, {
          bookings: [],
          segments: [
            { position: 0, occupancy: 0 },
            { position: 1, occupancy: 0 },
          ],
          capacity: 3,
        }),
      );
    },
  });
  await screen.findByRole("header", { name: "Check and publish" });
  return app;
}

const publishBodies = (client: FakeClient) =>
  client.calls
    .filter((call) => call.path === "/v1/trips/{id}/publish")
    .map((call) => call.input["body"]);

const box = (name: string) => screen.findByRole("checkbox", { name });

beforeAll(async () => {
  const { unmount } = await renderApp("/");
  await unmount();
}, 120_000);

describe("the box on Check and publish (spec 38, 3.2)", () => {
  it("the box is ticked and names both networks", async () => {
    await review(["facebook", "instagram"]);
    const ticked = await box("Also post it on PuffinRide's Facebook and Instagram");
    expect(ticked).toBeVisible();
    expect(ticked).toBeChecked();
    expect(screen.getByText(hint)).toBeVisible();
  });

  it("it names only Facebook when only Facebook is on", async () => {
    await review(["facebook"]);
    expect(await box("Also post it on PuffinRide's Facebook")).toBeChecked();
    expect(screen.queryByText(/Instagram/)).toBeNull();
  });

  it("it names only Instagram when only Instagram is on", async () => {
    await review(["instagram"]);
    expect(await box("Also post it on PuffinRide's Instagram")).toBeChecked();
  });

  it("it is left out when neither is on", async () => {
    await review([]);
    expect(await screen.findByRole("button", { name: "Publish ride" })).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("Publish sends the ticked networks", async () => {
    const { client } = await review(["facebook", "instagram"]);
    await box("Also post it on PuffinRide's Facebook and Instagram");
    await fireEvent.press(screen.getByRole("button", { name: "Publish ride" }));
    expect(await screen.findByRole("header", { name: "Your ride is published" })).toBeVisible();
    expect(publishBodies(client)).toEqual([{ postOnPages: ["facebook", "instagram"] }]);
  });

  it("unticked, Publish sends none", async () => {
    const { client } = await review(["facebook", "instagram"]);
    await fireEvent.press(await box("Also post it on PuffinRide's Facebook and Instagram"));
    expect(
      screen.getByRole("checkbox", { name: "Also post it on PuffinRide's Facebook and Instagram" }),
    ).not.toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Publish ride" }));
    expect(await screen.findByRole("header", { name: "Your ride is published" })).toBeVisible();
    expect(publishBodies(client)).toEqual([{ postOnPages: [] }]);
  });

  it("with neither on, Publish sends none", async () => {
    const { client } = await review([]);
    await fireEvent.press(await screen.findByRole("button", { name: "Publish ride" }));
    expect(await screen.findByRole("header", { name: "Your ride is published" })).toBeVisible();
    expect(publishBodies(client)).toEqual([{ postOnPages: [] }]);
  });
});

const both: PageNetwork[] = ["facebook", "instagram"];
const postLink = "https://www.facebook.com/111/posts/1";
const off: TripPages = { state: "off", networks: both, at: null, facebookLink: null };
// 14:20 in Iceland, which keeps UTC all year.
const due: TripPages = {
  state: "due",
  networks: both,
  at: "2026-11-14T14:20:00.000Z",
  facebookLink: null,
};
const posted: TripPages = {
  state: "posted",
  networks: both,
  at: "2026-11-14T14:20:00.000Z",
  facebookLink: postLink,
};
const takenOff: TripPages = { state: "taken_off", networks: both, at: null, facebookLink: null };

/**
 * Opens Share this ride of the north trip, published, standing on the pages
 * as `pages`; turning the switch answers with `next`, or fails.
 */
async function share(pages: TripPages, next?: TripPages | "refused") {
  const trip: MyTrip = { ...northMyTrip, bookingMode: "instant", pages };
  const app = await renderApp(`/drive/trips/${trip.id}/share`, {
    me: completeMe,
    setUp: (client) => {
      tripsApi(client, [trip]);
      driverApi(client, []);
      client.answer("/v1/trips/{id}/pages", () =>
        next === "refused"
          ? failure(409, "pages_not_changeable")
          : ok(200, { ...trip, pages: next ?? pages }),
      );
    },
  });
  await screen.findByRole("link", { name: "Follow PuffinRide on Facebook" });
  return app;
}

const pagesSwitch = () => screen.getByRole("switch", { name: /^On PuffinRide's pages/ });

const pagesBodies = (client: FakeClient) =>
  client.calls
    .filter((call) => call.path === "/v1/trips/{id}/pages")
    .map((call) => call.input["body"]);

/** Where `text` first shows in the screen's tree, to compare the order of parts. */
const placeOf = (text: string) => JSON.stringify(screen.toJSON()).indexOf(text);

describe("the part on Share this ride (spec 38, 3.2, items 4 and 5)", () => {
  it("off: says it is not on the pages, with the switch off, before Follow PuffinRide", async () => {
    await share(off);
    expect(pagesSwitch()).not.toBeChecked();
    expect(
      screen.getByText(
        "Not on PuffinRide's pages. Turn it on to post it on PuffinRide's Facebook and Instagram.",
      ),
    ).toBeVisible();
    expect(placeOf("On PuffinRide's pages")).toBeGreaterThan(0);
    expect(placeOf("On PuffinRide's pages")).toBeLessThan(placeOf("Follow PuffinRide on Facebook"));
  });

  it("due: says when it goes, in Iceland's time, with the switch on", async () => {
    await share(due);
    expect(pagesSwitch()).toBeChecked();
    expect(
      screen.getByText("It goes on PuffinRide's Facebook and Instagram at about 14:20."),
    ).toBeVisible();
  });

  it("posted: says since when, and links to the Facebook post", async () => {
    const opened = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await share(posted);
    expect(pagesSwitch()).toBeChecked();
    expect(screen.getByText("On PuffinRide's Facebook and Instagram since 14:20.")).toBeVisible();
    await fireEvent.press(screen.getByRole("link", { name: "See it on Facebook" }));
    expect(opened).toHaveBeenCalledWith(postLink);
    opened.mockRestore();
  });

  it("posted only as a story: names Instagram, with no link to Facebook", async () => {
    await share({ ...posted, networks: ["instagram"], facebookLink: null });
    expect(screen.getByText("On PuffinRide's Instagram since 14:20.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "See it on Facebook" })).toBeNull();
  });

  it("taken off: says so, with no switch", async () => {
    await share(takenOff);
    expect(screen.getByText("Taken off PuffinRide's pages.")).toBeVisible();
    expect(screen.queryByRole("switch", { name: /^On PuffinRide's pages/ })).toBeNull();
    // Said as it is turned off, not every time after.
    expect(screen.queryByText(/We remove the Facebook post/)).toBeNull();
  });

  it("none: the part is left out", async () => {
    await share({ state: "none", networks: [], at: null, facebookLink: null });
    expect(screen.queryByText(/PuffinRide's pages/)).toBeNull();
  });

  it("turning it on asks the API and shows when it goes", async () => {
    const { client } = await share(off, { ...due, at: "2026-11-14T12:01:00.000Z" });
    await fireEvent.press(pagesSwitch());
    expect(
      await screen.findByText("It goes on PuffinRide's Facebook and Instagram at about 12:01."),
    ).toBeVisible();
    expect(pagesSwitch()).toBeChecked();
    expect(pagesBodies(client)).toEqual([{ post: true }]);
  });

  it("turning it off before it goes puts it back to off", async () => {
    const { client } = await share(due, off);
    await fireEvent.press(pagesSwitch());
    expect(await screen.findByText(/^Not on PuffinRide's pages\./)).toBeVisible();
    expect(pagesBodies(client)).toEqual([{ post: false }]);
  });

  it("turning it off after posting says what becomes of each post", async () => {
    await share(posted, takenOff);
    await fireEvent.press(pagesSwitch());
    expect(await screen.findByText("Taken off PuffinRide's pages.")).toBeVisible();
    expect(
      screen.getByText(
        "We remove the Facebook post within a few minutes. The Instagram story ends by itself within 24 hours.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("switch", { name: /^On PuffinRide's pages/ })).toBeNull();
  });

  it("names only the posts there were when it is turned off", async () => {
    await share({ ...posted, networks: ["facebook"] }, { ...takenOff, networks: ["facebook"] });
    await fireEvent.press(pagesSwitch());
    expect(
      await screen.findByText("We remove the Facebook post within a few minutes."),
    ).toBeVisible();
    expect(screen.queryByText(/Instagram story/)).toBeNull();
  });

  it("keeps the switch as it was, and says so, when the change is refused", async () => {
    await share(off, "refused");
    await fireEvent.press(pagesSwitch());
    expect(await screen.findByText("Something went wrong on our side. Try again.")).toBeVisible();
    expect(pagesSwitch()).not.toBeChecked();
  });
});

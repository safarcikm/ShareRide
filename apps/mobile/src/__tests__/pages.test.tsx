import { fireEvent, screen } from "expo-router/testing-library";
import type { PageNetwork } from "@shareride/domain";
import { completeMe, renderApp } from "@/testing/app";
import type * as TestApp from "@/testing/app";
import { ok, type FakeClient } from "@/testing/fake-client";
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
// (spec 38, 3.2): the box on Check and publish.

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

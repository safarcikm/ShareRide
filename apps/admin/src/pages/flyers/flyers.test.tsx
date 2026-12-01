import {
  adminFlyersRoute,
  adminMeRoute,
  adminSetFlyerPlaceRoute,
  adminSignInOptionsRoute,
  adminSignInRoute,
  type AdminFlyer,
  type AdminMe,
} from "@shareride/contracts";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConsoleApp } from "../../app.tsx";
import { createFakeApi, createFakePasskeys } from "../../testing/fake-api.ts";

const anna: AdminMe = {
  userId: "0196f000-0000-7000-8000-000000000001",
  firstName: "Anna",
  locale: "en",
  sessionEndsAt: "2026-12-01T23:00:00.000Z",
};

const flyerOf = (more: Partial<AdminFlyer> = {}): AdminFlyer => ({
  number: 37,
  place: "Bónus Hella, notice board",
  scans: 12,
  recentScans: 4,
  lastScanOn: "2026-11-30",
  ...more,
});

function start(
  path = "/admin/flyers",
  flyers: AdminFlyer[] = [
    flyerOf(),
    flyerOf({ number: 2, place: null, scans: 3, recentScans: 0, lastScanOn: "2026-11-20" }),
  ],
  { signedIn = true, loadFails = false } = {},
) {
  window.history.replaceState(null, "", path);
  const api = createFakeApi();
  const state = { flyers };
  if (signedIn) {
    api.on(adminMeRoute, { status: 200, data: anna });
  } else {
    api.on(adminMeRoute, { status: 401, error: { code: "operator_unauthenticated" } });
    api.on(adminSignInOptionsRoute, { status: 200, data: { options: { challenge: "sign-in" } } });
    api.on(adminSignInRoute, { status: 200, data: anna });
  }
  api.on(adminFlyersRoute, () => ({
    status: 200,
    data: {
      scans: state.flyers.reduce((total, flyer) => total + flyer.scans, 0),
      recentScans: state.flyers.reduce((total, flyer) => total + flyer.recentScans, 0),
      recentFrom: "2026-11-25",
      flyers: state.flyers,
    },
  }));
  if (loadFails) api.on(adminFlyersRoute, { status: 500, error: { code: "internal_error" } });
  api.on(adminSetFlyerPlaceRoute, (input) => {
    const number = Number((input["params"] as { number: string }).number);
    const place = (input["body"] as { place: string }).place.trim();
    const old = state.flyers.find((flyer) => flyer.number === number);
    const saved = {
      ...(old ?? flyerOf({ number, scans: 0, recentScans: 0, lastScanOn: null })),
      place: place === "" ? null : place,
    };
    state.flyers = [...state.flyers.filter((flyer) => flyer.number !== number), saved];
    return { status: 200, data: saved };
  });
  render(<ConsoleApp client={api.client} passkeys={createFakePasskeys().passkeys} />);
  return { api, state };
}

const table = async () =>
  within(await screen.findByRole("table", { name: /the most scanned first/ }));

describe("the Flyers page", () => {
  it("is in the menu", async () => {
    start("/admin");
    const menu = await screen.findByRole("navigation", { name: "Console menu" });
    fireEvent.click(within(menu).getByRole("link", { name: "Flyers" }));
    expect(await screen.findByRole("heading", { name: "Flyers", level: 1 })).toBeTruthy();
    expect(window.location.pathname).toBe("/admin/flyers");
  });

  it("shows the totals and each flyer's scans and place, numbered as on the flyer", async () => {
    start();
    expect(await screen.findByText("Scans in all: 15. In the last 7 days: 4.")).toBeTruthy();
    const rows = (await table()).getAllByRole("row");
    expect(rows.map((row) => row.textContent)).toEqual([
      "Nr.Where it isScansLast 7 daysLast scan",
      "037Bónus Hella, notice board12430 November 2026Edit",
      "002Not noted3020 November 2026Edit",
    ]);
  });

  it("says when no flyer has been scanned or noted", async () => {
    start("/admin/flyers", []);
    expect(await screen.findByText("No flyer has been scanned or noted yet.")).toBeTruthy();
  });

  it("notes where a flyer is, and lists it", async () => {
    const { api } = start();
    const form = within(await screen.findByRole("form", { name: "Where a flyer is" }));
    fireEvent.change(form.getByLabelText("Flyer number"), { target: { value: "005" } });
    fireEvent.change(form.getByLabelText("Where it is"), { target: { value: " Kjarval, Hella " } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(await screen.findByText("Flyer 005: Kjarval, Hella.")).toBeTruthy();
    // The form is empty again, ready for the next flyer.
    const again = within(screen.getByRole("form", { name: "Where a flyer is" }));
    const number = again.getByLabelText<HTMLInputElement>("Flyer number");
    expect(number.value).toBe("");
    expect(again.getByLabelText<HTMLInputElement>("Where it is").value).toBe("");
    await waitFor(() => {
      expect(document.activeElement).toBe(number);
    });
    expect(api.called(adminSetFlyerPlaceRoute).at(-1)?.input).toMatchObject({
      params: { number: "5" },
      body: { place: "Kjarval, Hella" },
    });
    await waitFor(async () => {
      expect((await table()).getByText("Kjarval, Hella")).toBeTruthy();
    });
  });

  it("fills the form from a row's Edit, and removes a note left empty", async () => {
    start();
    fireEvent.click(await screen.findByRole("button", { name: "Edit the note on flyer 037" }));
    const form = within(screen.getByRole("form", { name: "Where a flyer is" }));
    expect(form.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("037");
    const place = form.getByLabelText<HTMLInputElement>("Where it is");
    expect(place.value).toBe("Bónus Hella, notice board");
    await waitFor(() => {
      expect(document.activeElement).toBe(place);
    });
    fireEvent.change(place, { target: { value: "" } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(await screen.findByText("The note on flyer 037 was removed.")).toBeTruthy();
  });

  it("checks the number and the note in the fields before sending", async () => {
    const { api } = start();
    const form = within(await screen.findByRole("form", { name: "Where a flyer is" }));
    fireEvent.change(form.getByLabelText("Flyer number"), { target: { value: "10000" } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(form.getByText("Write a number from 1 to 9999.")).toBeTruthy();
    expect(document.activeElement).toBe(form.getByLabelText("Flyer number"));
    fireEvent.change(form.getByLabelText("Flyer number"), { target: { value: "12" } });
    fireEvent.change(form.getByLabelText("Where it is"), { target: { value: "a".repeat(81) } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(form.getByText("Use at most 80 characters.")).toBeTruthy();
    expect(api.called(adminSetFlyerPlaceRoute)).toHaveLength(0);
  });

  it("keeps the list it has when loading it again fails", async () => {
    const { api } = start();
    const form = within(await screen.findByRole("form", { name: "Where a flyer is" }));
    api.on(adminFlyersRoute, { status: 500, error: { code: "internal_error" } });
    fireEvent.change(form.getByLabelText("Flyer number"), { target: { value: "2" } });
    fireEvent.change(form.getByLabelText("Where it is"), { target: { value: "Selfoss" } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(await screen.findByText("The flyers could not be loaded.")).toBeTruthy();
    expect(screen.getByText("Flyer 002: Selfoss.")).toBeTruthy();
    expect((await table()).getByText("Bónus Hella, notice board")).toBeTruthy();
  });

  it("says when the note was not saved", async () => {
    const { api } = start();
    api.on(adminSetFlyerPlaceRoute, { status: 500, error: { code: "internal_error" } });
    const form = within(await screen.findByRole("form", { name: "Where a flyer is" }));
    fireEvent.change(form.getByLabelText("Flyer number"), { target: { value: "8" } });
    fireEvent.change(form.getByLabelText("Where it is"), { target: { value: "Selfoss" } });
    fireEvent.click(form.getByRole("button", { name: "Save the note" }));
    expect(await form.findByText("The note was not saved. Try again.")).toBeTruthy();
  });

  describe("putting flyers up (spec 39, 3.6)", () => {
    const placingOn = () => document.cookie.split("; ").includes("sr_placing_flyers=1");

    afterEach(() => {
      document.cookie = "sr_placing_flyers=; Path=/; Max-Age=0";
    });

    it("starts and stops placing flyers in this browser", async () => {
      start();
      const box = within(await screen.findByRole("region", { name: "Putting flyers up" }));
      fireEvent.click(box.getByRole("button", { name: "Start placing flyers" }));
      expect(placingOn()).toBe(true);
      expect(box.getByText(/Placing flyers is on in this browser/)).toBeTruthy();
      expect(box.getByText(/It turns off by itself after 12 hours/)).toBeTruthy();
      fireEvent.click(box.getByRole("button", { name: "Stop placing flyers" }));
      expect(placingOn()).toBe(false);
      expect(box.getByRole("button", { name: "Start placing flyers" })).toBeTruthy();
    });

    it("shows that it is on when the page opens in a browser placing flyers", async () => {
      document.cookie = "sr_placing_flyers=1; Path=/";
      start();
      const box = within(await screen.findByRole("region", { name: "Putting flyers up" }));
      expect(box.getByRole("button", { name: "Stop placing flyers" })).toBeTruthy();
    });

    it("opens a scanned flyer's note, ready to write where it is", async () => {
      document.cookie = "sr_placing_flyers=1; Path=/";
      start("/admin/flyers?number=037");
      expect(
        await screen.findByText("Flyer 037 scanned. Write where it is, then save."),
      ).toBeTruthy();
      const form = within(screen.getByRole("form", { name: "Where a flyer is" }));
      expect(form.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("037");
      const place = form.getByLabelText<HTMLInputElement>("Where it is");
      expect(place.value).toBe("Bónus Hella, notice board");
      await waitFor(() => {
        expect(document.activeElement).toBe(place);
      });
      // Loading the page again does not fill the form again.
      expect(window.location.pathname).toBe("/admin/flyers");
      expect(window.location.search).toBe("");
    });

    it("starts a scanned flyer that has no note yet with an empty one", async () => {
      document.cookie = "sr_placing_flyers=1; Path=/";
      start("/admin/flyers?number=5");
      expect(
        await screen.findByText("Flyer 005 scanned. Write where it is, then save."),
      ).toBeTruthy();
      const form = within(screen.getByRole("form", { name: "Where a flyer is" }));
      expect(form.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("005");
      fireEvent.change(form.getByLabelText("Where it is"), {
        target: { value: "Olís, Hvolsvöllur" },
      });
      fireEvent.click(form.getByRole("button", { name: "Save the note" }));
      expect(await screen.findByText("Flyer 005: Olís, Hvolsvöllur.")).toBeTruthy();
      // While placing flyers the next one comes from the camera: no keyboard
      // for a number (out of placing mode the cursor goes there, above).
      const again = within(screen.getByRole("form", { name: "Where a flyer is" }));
      expect(again.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("");
      await act(async () => {
        await Promise.resolve();
      });
      expect(document.activeElement).toBe(document.body);
    });

    it("opens the scanned flyer after signing in, when the console's session had ended", async () => {
      document.cookie = "sr_placing_flyers=1; Path=/";
      start("/admin/flyers?number=037", undefined, { signedIn: false });
      fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
      expect(
        await screen.findByText("Flyer 037 scanned. Write where it is, then save."),
      ).toBeTruthy();
      const form = within(screen.getByRole("form", { name: "Where a flyer is" }));
      expect(form.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("037");
      expect(window.location.pathname).toBe("/admin/flyers");
      expect(window.location.search).toBe("");
    });

    it("can be stopped even when the list could not be loaded", async () => {
      document.cookie = "sr_placing_flyers=1; Path=/";
      start("/admin/flyers", undefined, { loadFails: true });
      expect(await screen.findByText("The flyers could not be loaded.")).toBeTruthy();
      const box = within(screen.getByRole("region", { name: "Putting flyers up" }));
      fireEvent.click(box.getByRole("button", { name: "Stop placing flyers" }));
      expect(placingOn()).toBe(false);
    });

    it("leaves the form empty for a number that is not a flyer's, and the address clean", async () => {
      start("/admin/flyers?number=abc");
      const form = within(await screen.findByRole("form", { name: "Where a flyer is" }));
      expect(form.getByLabelText<HTMLInputElement>("Flyer number").value).toBe("");
      expect(screen.queryByText(/scanned\. Write where it is/)).toBeNull();
      expect(window.location.search).toBe("");
    });
  });
});

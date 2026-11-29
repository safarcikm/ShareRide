import { describe, expect, it } from "vitest";
import { pagePostMessage, rideLines, type RidePostInput } from "./ride-post.ts";

const name = (is: string, en = is) => ({ is, en });

const ride: RidePostInput = {
  stopNames: [name("Reykjavík"), name("Borgarnes"), name("Blönduós"), name("Akureyri")],
  departsAt: new Date("2026-12-04T09:00:00Z"),
  bookingMode: "instant",
};

describe("pagePostMessage (spec 38, 3.3)", () => {
  it("writes the post in Icelandic, then English, then where to book", () => {
    expect(pagePostMessage(ride)).toBe(
      [
        "Far í boði: Reykjavík → Akureyri",
        "Föstudagur 4. desember kl. 09:00",
        "Mótsstaðir á leiðinni: Borgarnes, Blönduós",
        "",
        "Ride on offer: Reykjavík → Akureyri",
        "Friday 4 December at 09:00",
        "Stops on the way: Borgarnes, Blönduós",
        "",
        "Bókaðu sæti · Book a seat 👇",
      ].join("\n"),
    );
  });

  it("has no stops lines for a ride with no stops between", () => {
    const direct = { ...ride, stopNames: [name("Mjódd"), name("N1 Selfossi", "N1 Selfoss")] };
    expect(pagePostMessage(direct)).toBe(
      [
        "Far í boði: Mjódd → N1 Selfossi",
        "Föstudagur 4. desember kl. 09:00",
        "",
        "Ride on offer: Mjódd → N1 Selfoss",
        "Friday 4 December at 09:00",
        "",
        "Bókaðu sæti · Book a seat 👇",
      ].join("\n"),
    );
  });

  it("asks for a seat on a ride where the driver approves each booking", () => {
    expect(
      pagePostMessage({ ...ride, bookingMode: "approval" })
        .split("\n")
        .at(-1),
    ).toBe("Óskaðu eftir sæti · Ask for a seat 👇");
  });

  it("never holds a price, a fee or a seat count (R38.2)", () => {
    const words = pagePostMessage(ride);
    expect(words).not.toMatch(/kr\b|ISK|\bfee\b|gjald|\d+\s*(sæti|seats?)\b/i);
  });
});

describe("rideLines (spec 28, 3.4)", () => {
  it("starts a driver's own post with Býð far, as drivers do in the groups", () => {
    expect(rideLines(ride, "is", "driver")[0]).toBe("Býð far: Reykjavík → Akureyri");
    expect(rideLines(ride, "en", "driver")[0]).toBe("Offering a ride: Reykjavík → Akureyri");
  });

  it("leaves out the when line for a ride with no time yet", () => {
    expect(rideLines({ ...ride, departsAt: null }, "en", "driver")).toEqual([
      "Offering a ride: Reykjavík → Akureyri",
      "Stops on the way: Borgarnes, Blönduós",
    ]);
  });
});

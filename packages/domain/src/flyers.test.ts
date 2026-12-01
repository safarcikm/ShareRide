import { describe, expect, it } from "vitest";
import {
  flyerCampaignTags,
  flyerLabel,
  flyerLandingQuery,
  flyerNumberOf,
  flyerPlaceOf,
  flyerPlacingCookie,
  flyerPlacingPath,
  flyerRecentFrom,
  flyerScannedOf,
} from "./flyers.ts";

describe("flyerNumberOf", () => {
  it("reads one to four digits from 1 to 9999", () => {
    expect(flyerNumberOf("001")).toBe(1);
    expect(flyerNumberOf("37")).toBe(37);
    expect(flyerNumberOf("100")).toBe(100);
    expect(flyerNumberOf("9999")).toBe(9999);
  });

  it("is null for anything else", () => {
    for (const value of [
      undefined,
      null,
      "",
      "0",
      "000",
      "10000",
      "01234",
      "-1",
      "1.5",
      "3a",
      " 37",
      "٣٧",
    ]) {
      expect(flyerNumberOf(value)).toBeNull();
    }
  });
});

describe("flyerLabel", () => {
  it("writes at least three digits, as on the flyer", () => {
    expect(flyerLabel(1)).toBe("001");
    expect(flyerLabel(37)).toBe("037");
    expect(flyerLabel(100)).toBe("100");
    expect(flyerLabel(1234)).toBe("1234");
  });
});

describe("flyerCampaignTags", () => {
  it("names the flyer by its label", () => {
    expect(flyerCampaignTags(37)).toEqual({
      utm_source: "flyer",
      utm_medium: "qr",
      utm_campaign: "flyers",
      utm_content: "037",
    });
  });
});

describe("flyerLandingQuery", () => {
  const tags = [
    ["utm_source", "flyer"],
    ["utm_medium", "qr"],
    ["utm_campaign", "flyers"],
    ["utm_content", "037"],
  ];

  it("drops the number, keeps the other values and adds the flyer's tags", () => {
    expect(
      flyerLandingQuery(37, [
        ["f", "037"],
        ["lang", "en"],
      ]),
    ).toEqual([["lang", "en"], ...tags]);
  });

  it("replaces campaign tags the address had already", () => {
    expect(
      flyerLandingQuery(37, [
        ["utm_source", "elsewhere"],
        ["f", "37"],
        ["utm_term", "x"],
      ]),
    ).toEqual(tags);
  });

  it("only drops f when it was not a flyer's number", () => {
    expect(
      flyerLandingQuery(null, [
        ["f", "abc"],
        ["lang", "is"],
        ["utm_source", "x"],
      ]),
    ).toEqual([
      ["lang", "is"],
      ["utm_source", "x"],
    ]);
    expect(flyerLandingQuery(null, [["f", ""]])).toEqual([]);
  });
});

describe("flyerPlaceOf", () => {
  it("trims the note; an empty one removes it", () => {
    expect(flyerPlaceOf("  Bónus Hella, notice board ")).toEqual({
      ok: true,
      value: "Bónus Hella, notice board",
    });
    expect(flyerPlaceOf("   ")).toEqual({ ok: true, value: null });
  });

  it("takes at most 80 characters", () => {
    expect(flyerPlaceOf("a".repeat(80)).ok).toBe(true);
    expect(flyerPlaceOf("a".repeat(81))).toEqual({ ok: false, error: { code: "place_too_long" } });
  });
});

describe("flyerRecentFrom", () => {
  it("is the first of the last 7 days in Iceland, today included", () => {
    expect(flyerRecentFrom(new Date("2026-12-01T10:00:00Z"))).toBe("2026-11-25");
    expect(flyerRecentFrom(new Date("2026-03-03T23:59:00Z"))).toBe("2026-02-25");
  });
});

describe("placing flyers (spec 39, 3.6)", () => {
  it("opens the scanned flyer on the console's Flyers page, numbered as on the flyer", () => {
    expect(flyerPlacingPath(37)).toBe("/admin/flyers?number=037");
    expect(flyerPlacingPath(1234)).toBe("/admin/flyers?number=1234");
  });

  it("reads the scanned flyer back from that page's query", () => {
    expect(flyerScannedOf("?number=037")).toBe(37);
    expect(flyerScannedOf("?lang=en&number=2")).toBe(2);
    expect(flyerScannedOf("")).toBeNull();
    expect(flyerScannedOf("?number=0")).toBeNull();
    expect(flyerScannedOf("?number=abc")).toBeNull();
  });

  it("is a cookie of its own, apart from the console's session", () => {
    expect(flyerPlacingCookie).toBe("sr_placing_flyers");
  });
});

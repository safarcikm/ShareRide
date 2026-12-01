import { describe, expect, it } from "vitest";
import {
  flyerCampaignTags,
  flyerLabel,
  flyerNumberOf,
  flyerPlaceOf,
  flyerRecentFrom,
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

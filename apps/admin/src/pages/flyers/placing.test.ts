import { describe, expect, it } from "vitest";
import { placingCookie } from "./placing.ts";

describe("the placing cookie (spec 39, 3.6)", () => {
  it("lasts 12 hours on the whole site, sent when a camera opens the site", () => {
    expect(placingCookie(true, true)).toBe(
      "sr_placing_flyers=1; Path=/; Max-Age=43200; SameSite=Lax; Secure",
    );
  });

  it("is only Secure on https, so it works on a local http console", () => {
    expect(placingCookie(true, false)).toBe(
      "sr_placing_flyers=1; Path=/; Max-Age=43200; SameSite=Lax",
    );
  });

  it("is removed at once when placing stops", () => {
    expect(placingCookie(false, true)).toBe(
      "sr_placing_flyers=; Path=/; Max-Age=0; SameSite=Lax; Secure",
    );
  });
});

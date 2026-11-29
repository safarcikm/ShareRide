import { describe, expect, it } from "vitest";
import { handOverDue, nextTryAt, pagePostTimes, tooLateToPost } from "./limits.ts";

const now = new Date("2026-12-04T10:00:00Z");
const minutesOn = (date: Date | null) =>
  date === null ? null : (date.getTime() - now.getTime()) / 60_000;

describe("pagePostTimes (spec 38, 3.1, 3.4 and 3.6)", () => {
  it("holds the spec's numbers", () => {
    expect(pagePostTimes).toEqual({
      delayMinutes: 15,
      laterMinutes: 1,
      leadHours: 2,
      storiesPerDay: 40,
      tries: [1, 5, 30, 120],
      removalEveryMinutes: 60,
      removalHandOverHours: 24,
      storyLifeHours: 24,
    });
  });
});

describe("nextTryAt (spec 38, 3.6, item 4)", () => {
  it("tries a post again after 1, 5, 30 and 120 minutes, then gives up", () => {
    expect([1, 2, 3, 4, 5].map((attempts) => minutesOn(nextTryAt(attempts, now, false)))).toEqual([
      1,
      5,
      30,
      120,
      null,
    ]);
  });

  it("keeps trying a removal once an hour after that (3.5)", () => {
    expect([1, 4, 5, 50].map((attempts) => minutesOn(nextTryAt(attempts, now, true)))).toEqual([
      1, 120, 60, 60,
    ]);
  });
});

describe("handOverDue (spec 38, 3.5)", () => {
  it("hands a removal over to the operator after 24 hours of failing", () => {
    const since = new Date("2026-12-03T10:00:00Z");
    expect(handOverDue(since, new Date("2026-12-04T09:59:00Z"))).toBe(false);
    expect(handOverDue(since, now)).toBe(true);
  });
});

describe("tooLateToPost (R38.3)", () => {
  it("is too late under 2 hours before the first departure, and not at 2 hours", () => {
    const twoHours = new Date(now.getTime() + 2 * 3_600_000);
    expect(tooLateToPost(twoHours, now)).toBe(false);
    expect(tooLateToPost(new Date(twoHours.getTime() - 1), now)).toBe(true);
    expect(tooLateToPost(now, now)).toBe(true);
  });
});

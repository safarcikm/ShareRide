import { describe, expect, it } from "vitest";
import {
  pagePostStep,
  type PagePostFacts,
  type PagePostState,
  type RideAsFindShowsIt,
} from "./steps.ts";

const at = (time: string) => new Date(`2026-12-04T${time}:00Z`);

const post = (over: Partial<PagePostState> = {}): PagePostState => ({
  network: "facebook",
  status: "due",
  dueAt: at("10:00"),
  nextTryAt: null,
  wordsHash: null,
  ...over,
});

const ride = (over: Partial<RideAsFindShowsIt> = {}): RideAsFindShowsIt => ({
  shown: true,
  bookable: true,
  departsAt: at("18:00"),
  chosen: ["facebook", "instagram"],
  ...over,
});

const facts = (over: Partial<PagePostFacts> = {}): PagePostFacts => ({
  switchOn: true,
  storiesInLastDay: 0,
  wordsHash: "words-1",
  ...over,
});

describe("pagePostStep (spec 38, 3.1 and 3.5)", () => {
  it("waits until 15 minutes after publishing", () => {
    expect(pagePostStep(post(), ride(), at("09:59"), facts())).toEqual({ kind: "wait" });
  });

  it("posts when due on a chosen network", () => {
    expect(pagePostStep(post(), ride(), at("10:00"), facts())).toEqual({ kind: "post" });
    const story = post({ network: "instagram" });
    expect(pagePostStep(story, ride(), at("10:01"), facts())).toEqual({ kind: "post" });
  });

  it("skips a ride that now leaves within 2 hours", () => {
    const soon = ride({ departsAt: at("11:59") });
    expect(pagePostStep(post(), soon, at("10:00"), facts())).toEqual({
      kind: "skip",
      reason: "too_late",
    });
    expect(pagePostStep(post(), ride({ departsAt: at("12:00") }), at("10:00"), facts())).toEqual({
      kind: "post",
    });
  });

  it("skips a ride with no free seat left on any stretch, as Find shows it to nobody", () => {
    expect(pagePostStep(post(), ride({ bookable: false }), at("10:00"), facts())).toEqual({
      kind: "skip",
      reason: "full",
    });
  });

  it("keeps a posted Facebook post when the ride fills up: a ride is posted once", () => {
    const up = post({ status: "posted", wordsHash: "words-1" });
    expect(pagePostStep(up, ride({ bookable: false }), at("10:00"), facts())).toEqual({
      kind: "none",
    });
  });

  it("skips a ride Find no longer shows", () => {
    expect(pagePostStep(post(), ride({ shown: false }), at("10:00"), facts())).toEqual({
      kind: "skip",
      reason: "not_shown",
    });
    expect(pagePostStep(post(), null, at("10:00"), facts())).toEqual({
      kind: "skip",
      reason: "not_shown",
    });
  });

  it("cancels a due post whose network the driver took back", () => {
    const onlyStory = ride({ chosen: ["instagram"] });
    expect(pagePostStep(post(), onlyStory, at("09:50"), facts())).toEqual({ kind: "cancel" });
  });

  it("skips when the console's switch is off at the due time", () => {
    expect(pagePostStep(post(), ride(), at("10:00"), facts({ switchOn: false }))).toEqual({
      kind: "skip",
      reason: "switch_off",
    });
  });

  it("skips a story past 40 in 24 hours, and never a Facebook post for it", () => {
    const story = post({ network: "instagram" });
    expect(pagePostStep(story, ride(), at("10:00"), facts({ storiesInLastDay: 40 }))).toEqual({
      kind: "skip",
      reason: "daily_limit",
    });
    expect(pagePostStep(story, ride(), at("10:00"), facts({ storiesInLastDay: 39 }))).toEqual({
      kind: "post",
    });
    expect(pagePostStep(post(), ride(), at("10:00"), facts({ storiesInLastDay: 40 }))).toEqual({
      kind: "post",
    });
  });

  it("changes a Facebook post whose words changed, and never a story", () => {
    const posted = post({ status: "posted", wordsHash: "words-0" });
    expect(pagePostStep(posted, ride(), at("12:00"), facts())).toEqual({ kind: "change" });
    expect(pagePostStep({ ...posted, wordsHash: "words-1" }, ride(), at("12:00"), facts())).toEqual(
      { kind: "none" },
    );
    const story = post({ network: "instagram", status: "posted", wordsHash: "words-0" });
    expect(pagePostStep(story, ride(), at("12:00"), facts())).toEqual({ kind: "none" });
  });

  it("removes a Facebook post when the ride is not shown, has left, or its trip is gone", () => {
    const posted = post({ status: "posted", wordsHash: "words-1" });
    expect(pagePostStep(posted, ride({ shown: false }), at("12:00"), facts())).toEqual({
      kind: "remove",
    });
    expect(pagePostStep(posted, ride(), at("18:00"), facts())).toEqual({ kind: "remove" });
    expect(pagePostStep(posted, null, at("12:00"), facts())).toEqual({ kind: "remove" });
  });

  it("removes a Facebook post the driver took back", () => {
    const posted = post({ status: "posted", wordsHash: "words-1" });
    expect(pagePostStep(posted, ride({ chosen: [] }), at("12:00"), facts())).toEqual({
      kind: "remove",
    });
  });

  it("never removes a story", () => {
    const story = post({ network: "instagram", status: "posted" });
    expect(pagePostStep(story, ride({ shown: false }), at("12:00"), facts())).toEqual({
      kind: "none",
    });
    expect(pagePostStep(story, null, at("12:00"), facts())).toEqual({ kind: "none" });
  });

  it("leaves posts up when the console's switch goes off", () => {
    const posted = post({ status: "posted", wordsHash: "words-1" });
    expect(pagePostStep(posted, ride(), at("12:00"), facts({ switchOn: false }))).toEqual({
      kind: "none",
    });
  });

  it("waits for the next try", () => {
    const failed = post({ nextTryAt: at("10:05") });
    expect(pagePostStep(failed, ride(), at("10:04"), facts())).toEqual({ kind: "wait" });
    expect(pagePostStep(failed, ride(), at("10:05"), facts())).toEqual({ kind: "post" });
    const removing = post({ status: "posted", nextTryAt: at("13:00") });
    expect(pagePostStep(removing, null, at("12:30"), facts())).toEqual({ kind: "wait" });
  });

  it("does nothing more with a post that is done", () => {
    for (const status of ["removed", "cancelled", "skipped", "given_up"] as const) {
      expect(pagePostStep(post({ status }), ride(), at("10:00"), facts())).toEqual({
        kind: "none",
      });
    }
  });
});

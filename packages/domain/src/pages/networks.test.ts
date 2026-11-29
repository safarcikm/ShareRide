import { describe, expect, it } from "vitest";
import { pageNetworksOn } from "./networks.ts";

const off = { post_rides_facebook: 0, post_rides_instagram: 0 };
const on = { post_rides_facebook: 1, post_rides_instagram: 1 };
const both = { facebook: true, instagram: true };

describe("pageNetworksOn (spec 38, 3.2, item 2)", () => {
  it("names the networks whose switch is on and whose keys are set, Facebook first", () => {
    expect(pageNetworksOn(on, both)).toEqual(["facebook", "instagram"]);
    expect(pageNetworksOn({ ...off, post_rides_instagram: 1 }, both)).toEqual(["instagram"]);
  });

  it("leaves out a network that is on without its keys (3.6, item 1)", () => {
    expect(pageNetworksOn(on, { facebook: true, instagram: false })).toEqual(["facebook"]);
    expect(pageNetworksOn(on, { facebook: false, instagram: false })).toEqual([]);
  });

  it("names none while both switches are off", () => {
    expect(pageNetworksOn(off, both)).toEqual([]);
  });
});

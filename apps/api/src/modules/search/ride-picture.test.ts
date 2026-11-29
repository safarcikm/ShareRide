import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rideOf, type RideSource } from "./link-preview.ts";
import {
  createRidePictures,
  drawPageStory,
  drawRide,
  drawStory,
  layOutRide,
  layOutStory,
  pictureSize,
  rideSvg,
  storyFileName,
  storyScene,
  storySize,
  storySvg,
  textWidth,
} from "./ride-picture.ts";

const stop = (name: string, plannedAt = "2026-11-27T09:00:00.000Z") => ({
  meetingPoint: { name: { is: name, en: name } },
  plannedAt,
});

function ride(names: readonly string[], state: RideSource["part"]["state"] = "open") {
  const found = rideOf({
    id: "6f1c2f9e-3b1a-4c7d-9e2f-0a1b2c3d4e5f",
    stops: names.map((name) => stop(name)),
    part: { board: 0, alight: names.length - 1, state },
  });
  if (found === undefined) throw new Error("no ride");
  return found;
}

const short = ride(["Reykjavík – BSÍ", "Borgarnes – N1", "Blönduós – N1", "Akureyri – Hof"]);
const longest = ride([
  "Brautarholt á Skeiðum – stoppistöð Strætó",
  "Sólheimar í Grímsnesi – Verslunin Vala",
]);
const manyStops = ride([
  "Reykjavík – BSÍ",
  "Hveragerði – N1",
  "Selfoss – Olís",
  "Hella – N1",
  "Hvolsvöllur – N1",
  "Skógar – Skógafoss",
  "Vík – N1",
  "Kirkjubæjarklaustur – N1",
  "Höfn – N1",
]);

/** Room for words: the picture's width less a margin each side (spec 23, 3.10, item 2). */
const room = pictureSize.width - 2 * pictureSize.margin;

describe("a ride's picture (spec 23, 3.10)", () => {
  it("is a PNG of 1200 by 630", async () => {
    const png = await drawRide(short, "en");
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const header = Buffer.from(png.subarray(16, 24));
    expect([header.readUInt32BE(0), header.readUInt32BE(4)]).toEqual([1200, 630]);
  });

  it("puts a short route on one line, large", () => {
    const layout = layOutRide(short, "en");
    expect(layout.route.lines).toEqual([["Reykjavík – BSÍ", "Akureyri – Hof"]]);
    expect(layout.route.size).toBeGreaterThanOrEqual(64);
  });

  it("fits the longest names, breaking before the arrow", () => {
    const layout = layOutRide(longest, "is");
    expect(layout.route.lines).toEqual([
      ["Brautarholt á Skeiðum – stoppistöð Strætó"],
      ["", "Sólheimar í Grímsnesi – Verslunin Vala"],
    ]);
    for (const width of layout.route.widths) expect(width).toBeLessThanOrEqual(room);
  });

  it("names the stops that fit, then how many more", () => {
    const layout = layOutRide(manyStops, "en");
    expect(layout.stops).toMatch(/^Stops on the way: Hveragerði – N1, .* and \d more$/);
    expect(textWidth(layout.stops ?? "", "stops")).toBeLessThanOrEqual(room);
    expect(layOutRide(manyStops, "is").stops).toMatch(/ og \d til viðbótar$/);
  });

  it("leaves the stops out of a ride with none between", () => {
    const direct = ride(["Reykjavík – BSÍ", "Akureyri – Hof"]);
    expect(layOutRide(direct, "en").stops).toBeNull();
  });

  it("says when it leaves, the weekday first", () => {
    expect(layOutRide(short, "is").when).toBe("Föstudagur 27. nóvember kl. 09:00");
    expect(layOutRide(short, "en").when).toBe("Friday 27 November at 09:00");
  });

  it("shows the Free seats tag only while seats can be booked", () => {
    expect(rideSvg(short, "en")).toContain("Free seats");
    expect(rideSvg(ride(["A – 1", "B – 2"], "full"), "en")).not.toContain("Free seats");
  });

  it("writes names as text, never as markup", () => {
    const odd = ride(["Bakarí & <Co>", "Vík – N1"]);
    const svg = rideSvg(odd, "en");
    expect(svg).toContain("Bakarí &amp; &lt;Co&gt;");
    expect(svg).not.toContain("<Co>");
  });

  it("leaves out characters a picture cannot hold, instead of failing", async () => {
    const odd = ride(["Vík\u0001 – N1", "Höfn – N1"]);
    expect(rideSvg(odd, "en")).not.toContain("\u0001");
    expect((await drawRide(odd, "en")).length).toBeGreaterThan(0);
  });

  it("draws f and l as two letters, never as one joined letter", () => {
    // resvg cannot turn ligatures off, and its "fl" in Fredoka looks like "ƀ" (Kefƀavík).
    const svg = rideSvg(ride(["Hlemmur", "Keflavíkurflugvöllur"]), "is");
    expect(svg).toContain("Kef\u200Clavíkurf\u200Clugvöllur");
    const words = [...svg.matchAll(/>([^<]*)<\/text>/g)].map(([, text]) => text).join(" ");
    expect(words).not.toMatch(/f\p{L}/u);
  });

  it("keeps the count of more stops when even one name is too long", () => {
    const long = "Kirkjubæjarklaustur – við upplýsingamiðstöðina í Skaftárstofu og gömlu kirkjuna";
    const layout = layOutRide(ride(["Reykjavík – BSÍ", long, "Vík – N1", "Höfn – N1"]), "en");
    expect(layout.stops).toMatch(/… and 1 more$/);
    expect(textWidth(layout.stops ?? "", "stops")).toBeLessThanOrEqual(room);
  });
});

/** A JPEG's width and height, from its start-of-frame marker. */
function jpegSize(jpeg: Buffer): { width: number; height: number } {
  let at = 2;
  while (at < jpeg.length) {
    const marker = jpeg.readUInt16BE(at);
    const length = jpeg.readUInt16BE(at + 2);
    if (marker >= 0xffc0 && marker <= 0xffc2) {
      return { height: jpeg.readUInt16BE(at + 5), width: jpeg.readUInt16BE(at + 7) };
    }
    at += 2 + length;
  }
  throw new Error("No start of frame.");
}

/** Room for words in a story: its width less a margin each side (spec 28, 3.5). */
const storyRoom = storySize.width - 2 * storySize.margin;

/** Each line of words in a story's SVG: its baseline, its size and its words. */
const storyWords = (svg: string) =>
  [
    ...svg.matchAll(/<text x="[^"]+" y="([^"]+)"[^>]* font-size="([^"]+)"[^>]*>([^<]*)<\/text>/g),
  ].map(([, y = "0", size = "0", text = ""]) => ({
    y: Number(y),
    size: Number(size),
    // As read, without the marks that keep "f" and the next letter apart.
    text: text.replaceAll("\u200C", ""),
  }));

describe("a ride's story picture (spec 28, 3.5)", () => {
  it("is a PNG of 1080 by 1920", async () => {
    const png = await drawStory(short, "en");
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const header = Buffer.from(png.subarray(16, 24));
    expect([header.readUInt32BE(0), header.readUInt32BE(4)]).toEqual([1080, 1920]);
  });

  it("puts one end of the route under the other, large", () => {
    const layout = layOutStory(short, "en");
    expect(layout.route.ends).toEqual([["Reykjavík – BSÍ"], ["Akureyri – Hof"]]);
    expect(layout.route.size).toBeGreaterThanOrEqual(90);
  });

  it("puts the longest names on two lines each, then shortens what is left", () => {
    const layout = layOutStory(longest, "is");
    expect(layout.route.ends.map((end) => end.length)).toEqual([2, 2]);
    expect(layout.route.ends.flat().join(" ")).toBe(
      "Brautarholt á Skeiðum – stoppistöð Strætó Sólheimar í Grímsnesi – Verslunin Vala",
    );
    expect(layout.route.size).toBeGreaterThanOrEqual(64);
    const longer = layOutStory(
      ride([
        "Brautarholt á Skeiðum – stoppistöð Strætó við gamla samkomuhúsið við Skeiðaveg",
        "Vík – N1",
      ]),
      "is",
    );
    const [first] = longer.route.ends;
    expect(first).toHaveLength(2);
    expect(first.at(-1)).toMatch(/…$/);
    for (const line of longer.route.ends.flat()) {
      expect(textWidth(line, "route", longer.route.size)).toBeLessThanOrEqual(storyRoom);
    }
  });

  it("names the stops on lines that fit, then how many more", () => {
    const layout = layOutStory(manyStops, "en");
    expect(layout.stops.length).toBeGreaterThan(0);
    expect(layout.stops.length).toBeLessThanOrEqual(3);
    expect(layout.stops[0]?.replaceAll("\u00A0", " ")).toMatch(
      /^Stops on the way: Hveragerði – N1/,
    );
    for (const line of layout.stops) {
      expect(textWidth(line, "stops", layout.stopsSize)).toBeLessThanOrEqual(storyRoom);
    }
    expect(layOutStory(ride(["Reykjavík – BSÍ", "Akureyri – Hof"]), "en").stops).toEqual([]);
  });

  it("keeps every word out of the top and the bottom, where Instagram has its buttons", () => {
    for (const shown of [short, longest, manyStops]) {
      for (const [locale, linkInBio] of [
        ["is", false],
        ["en", false],
        ["is", true],
      ] as const) {
        const words = storyWords(storySvg(shown, locale, { linkInBio }));
        expect(words.length).toBeGreaterThan(3);
        for (const { y, size, text } of words) {
          expect(y - size, text).toBeGreaterThanOrEqual(storySize.safeTop);
          expect(y + size * 0.3, text).toBeLessThanOrEqual(storySize.height - storySize.safeBottom);
        }
      }
    }
  });

  it("keeps every word above the mountains, with the longest names and the most stops", () => {
    const tallest = ride([
      "Brautarholt á Skeiðum – stoppistöð Strætó",
      ...manyStops.stops.slice(1, -1).map((one) => one.name.is),
      "Sólheimar í Grímsnesi – Verslunin Vala",
    ]);
    for (const shown of [short, longest, manyStops, tallest]) {
      for (const [locale, linkInBio] of [
        ["is", false],
        ["en", false],
        ["is", true],
      ] as const) {
        const words = storyWords(storySvg(shown, locale, { linkInBio })).filter(
          ({ text }) => text !== "Free seats" && text !== "Laus sæti",
        );
        for (const { y, size, text } of words) {
          expect(y + size * 0.3, text).toBeLessThanOrEqual(storyScene.peak - 24);
        }
      }
    }
    const layout = layOutStory(tallest, "is");
    expect(layout.route.ends.map((end) => end.length)).toEqual([2, 2]);
    expect(layout.stops).toHaveLength(3);
  });

  it("breaks the stops' line between names, never inside one", () => {
    for (const locale of ["is", "en"] as const) {
      const lines = layOutStory(manyStops, locale).stops;
      const names = manyStops.stops.slice(1, -1).map((one) => one.name[locale]);
      const shown = names.filter((name) =>
        lines.join(" ").replaceAll("\u00A0", " ").includes(name),
      );
      expect(shown.length).toBeGreaterThan(2);
      for (const name of shown) {
        expect(
          lines.some((line) => line.replaceAll("\u00A0", " ").includes(name)),
          name,
        ).toBe(true);
      }
    }
  });

  it("shows what the link preview shows, and the Free seats tag only while seats can be booked", () => {
    const words = storyWords(storySvg(short, "en")).map(({ text }) => text);
    expect(words).toContain("Friday 27 November at 09:00");
    expect(words).toContain("Free seats");
    expect(storySvg(ride(["A – 1", "B – 2"], "full"), "en")).not.toContain("Free seats");
    expect(storySvg(ride(["Bakarí & <Co>", "Vík – N1"]), "en")).not.toContain("<Co>");
  });

  it("the page's story says Hlekkur í prófíl and puffinride.is, the driver's only puffinride.is (spec 38, 3.4)", () => {
    const page = storyWords(storySvg(short, "is", { linkInBio: true })).map(({ text }) => text);
    expect(page).toContain("Hlekkur í prófíl");
    expect(page).toContain("puffinride.is");
    // Under the day and time, the link in bio above the address.
    const words = storyWords(storySvg(short, "is", { linkInBio: true }));
    const y = (text: string) => words.find((word) => word.text === text)?.y ?? Number.NaN;
    expect(y("Hlekkur í prófíl")).toBeGreaterThan(y("Föstudagur 27. nóvember kl. 09:00"));
    expect(y("puffinride.is")).toBeGreaterThan(y("Hlekkur í prófíl"));
    expect(storySvg(short, "en", { linkInBio: true })).toContain("Link in bio");

    const drivers = storyWords(storySvg(short, "is")).map(({ text }) => text);
    expect(drivers).toContain("puffinride.is");
    expect(drivers).not.toContain("Hlekkur í prófíl");
  });

  it("is a JPEG of 1080 by 1920 for PuffinRide's Instagram (spec 38, 3.4)", async () => {
    const jpeg = await drawPageStory(short, "is");
    expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(jpegSize(jpeg)).toEqual({ width: 1080, height: 1920 });
  });

  it("is saved under a name from its route", () => {
    expect(storyFileName(short, "en")).toBe("puffinride-reykjavik-bsi-akureyri-hof.png");
    const icelandic = ride(["Þórshöfn – Ráðhús", "Ægisíða – Bæjarlækur"]);
    expect(storyFileName(icelandic, "is")).toBe(
      "puffinride-thorshofn-radhus-aegisida-baejarlaekur.png",
    );
    // No letter or digit a file name can keep: the name alone.
    expect(storyFileName(ride(["Αθήνα", "Σπάρτη"]), "en")).toBe("puffinride.png");
  });
});

describe("the pictures the API keeps (spec 23, 3.10, item 4)", () => {
  const other = ride(["Selfoss – Olís", "Vík – N1"]);

  it("draws a ride once and keeps the picture", async () => {
    const pictures = createRidePictures();
    const first = await pictures.picture(short, "en");
    expect(first).toBeInstanceOf(Buffer);
    expect(await pictures.picture(short, "en")).toBe(first);
    expect(await pictures.picture(short, "is")).not.toBe(first);
  });

  it("draws again once what it shows has changed", async () => {
    const pictures = createRidePictures();
    const open = await pictures.picture(short, "en");
    const full = ride(
      ["Reykjavík – BSÍ", "Borgarnes – N1", "Blönduós – N1", "Akureyri – Hof"],
      "full",
    );
    expect(await pictures.picture(full, "en")).not.toBe(open);
  });

  it("forgets the oldest picture when it holds as many as it may", async () => {
    const pictures = createRidePictures({ capacity: 1 });
    const first = await pictures.picture(short, "en");
    await pictures.picture(other, "en");
    expect(await pictures.picture(short, "en")).not.toBe(first);
  });

  it("keeps a ride's story apart from its link preview", async () => {
    const pictures = createRidePictures();
    const preview = await pictures.picture(short, "en");
    const story = await pictures.picture(short, "en", "story");
    expect(story).not.toBe(preview);
    expect(await pictures.picture(short, "en", "story")).toBe(story);
    const pageStory = await pictures.picture(short, "is", "pageStory");
    expect(pageStory?.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(await pictures.picture(short, "is", "pageStory")).toBe(pageStory);
  });

  it("is busy rather than drawing more than it may at once", async () => {
    const pictures = createRidePictures({ drawingAtOnce: 1 });
    const drawing = pictures.picture(short, "en");
    expect(await pictures.picture(other, "en")).toBeUndefined();
    expect(await drawing).toBeInstanceOf(Buffer);
    expect(await pictures.picture(other, "en")).toBeInstanceOf(Buffer);
  });
});

describe("the drawings copied for the API (scripts/export-icons.ts)", () => {
  it("are the app's own", () => {
    for (const [copy, original] of [
      ["puffins-in-car.svg", "share/puffins-in-car.svg"],
      ["icon.svg", "logo/icon.svg"],
    ]) {
      const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
      expect(read(`../../../assets/trip-preview/${copy}`), copy).toBe(
        read(`../../../../mobile/assets/${original}`),
      );
    }
  });
});

// A shared ride's picture for its link preview (spec 23, 3.10; ADR 0049),
// and the same ride standing up for a story (spec 28, 3.5): an SVG in
// PuffinRide's look, turned into a PNG with resvg. It shows the route, the
// day and time, the stops on the way and the Iceland scene with the puffin
// driver's car; never a name, a photo, a price or a seat count (R23.8,
// R28.2).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderAsync, Resvg, type ResvgRenderOptions } from "@resvg/resvg-js";
import { encode as encodeJpeg } from "jpeg-js";
import { capitalised, createTranslator, type Locale } from "@shareride/i18n";
import { colors, icelandScene, people } from "@shareride/ui";
import { endsOf, rideVersion, whenOf, type Ride } from "./link-preview.ts";

/** The size link previews want, and the margin words keep from each side. */
export const pictureSize = { width: 1200, height: 630, margin: 56 } as const;

/**
 * The app's fonts (SIL Open Font License) and drawings, copied here by
 * `node scripts/export-icons.ts` in apps/mobile: the API's image has no
 * apps/mobile.
 */
const assets = join(import.meta.dirname, "..", "..", "..", "assets", "trip-preview");
const fontFiles = ["Fredoka_600SemiBold.ttf", "Nunito_700Bold.ttf", "Nunito_600SemiBold.ttf"].map(
  (file) => join(assets, file),
);
// resvg draws no words at all, without a word of warning, when a font is missing.
for (const file of fontFiles) {
  if (!existsSync(file)) throw new Error(`The ride picture's font is missing: ${file}`);
}
const renderOptions: ResvgRenderOptions = {
  font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Nunito" },
};

const inner = (svg: string) =>
  svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>"));

/** The front page's car with the puffins (viewBox 4 9 190 108), without the one in the back seat. */
const car = (() => {
  const drawing = inner(readFileSync(join(assets, "puffins-in-car.svg"), "utf8"));
  const back = drawing.indexOf('<g transform="translate(58 57)');
  const driver = drawing.indexOf('<g transform="translate(96 58)');
  if (back < 0 || driver < back) throw new Error("The car drawing has changed: find its back seat");
  return drawing.slice(0, back) + drawing.slice(driver);
})();
const carBox = { x: 4, y: 9, width: 190, height: 108, wheelBottom: 115 } as const;

/** The app icon (viewBox 0 0 100 100), without its title. */
const icon = inner(readFileSync(join(assets, "icon.svg"), "utf8")).replace(
  /<title>[^<]*<\/title>/,
  "",
);

const light = colors.light;
const scene = icelandScene.light;

/** The kinds of words on the picture: family, weight and size. */
const styles = {
  name: { family: "Fredoka", weight: 600, size: 28 },
  route: { family: "Fredoka", weight: 600, size: 76 },
  when: { family: "Nunito", weight: 700, size: 34 },
  stops: { family: "Nunito", weight: 600, size: 26 },
  tag: { family: "Fredoka", weight: 600, size: 26 },
} as const;
type Style = keyof typeof styles;

/** Characters XML cannot hold at all: control characters other than tab and line breaks. */
// eslint-disable-next-line no-control-regex -- these are the characters it removes
const notInXml = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

const escapeXml = (text: string) =>
  text
    .replace(notInXml, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * A zero-width non-joiner after each "f" that a letter follows, so "fl", "fi" and "ff" stay two
 * letters: resvg cannot turn ligatures off, and its "fl" in Fredoka looks like "ƀ" (Kefƀavík).
 */
const withoutLigatures = (text: string) => text.replace(/f(?=\p{L})/gu, "f\u200C");

function textElement(
  text: string,
  style: Style,
  x: number,
  y: number,
  options: { size?: number; fill?: string; anchor?: "start" | "middle" | "end" } = {},
): string {
  const { family, weight } = styles[style];
  const size = options.size ?? styles[style].size;
  return (
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${family}" font-weight="${String(weight)}" ` +
    `font-size="${size.toFixed(1)}" fill="${options.fill ?? light.text}" text-anchor="${options.anchor ?? "start"}">${escapeXml(withoutLigatures(text))}</text>`
  );
}

/** Widths measured before: the same meeting point names come up again and again. */
const widths = new Map<string, number>();

/** How wide a text is drawn, in pixels, measured with the fonts the picture uses. */
export function textWidth(text: string, style: Style, size: number = styles[style].size): number {
  if (text.trim() === "") return 0;
  const key = `${style}\u0000${String(size)}\u0000${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="400">${textElement(text, style, 0, 200, { size })}</svg>`;
  const box = new Resvg(svg, renderOptions).getBBox();
  const width = box === undefined ? 0 : box.x + box.width;
  if (widths.size >= 5000) widths.clear();
  widths.set(key, width);
  return width;
}

/** The arrow between the two ends, and the gap on each side of it, for a route size. */
const arrow = (size: number) => ({ width: size * 0.72, gap: size * 0.32 });

/** A text shortened with an ellipsis until it fits, for names longer than any we have now. */
function shortened(text: string, style: Style, size: number, room: number): string {
  if (textWidth(text, style, size) <= room) return text;
  let kept = text;
  while (kept.length > 1 && textWidth(`${kept}…`, style, size) > room) kept = kept.slice(0, -1);
  return `${kept.trimEnd()}…`;
}

export interface RideLayout {
  /** One line [from, to], or two lines [from] and ["", to], where "" is the arrow. */
  readonly route: {
    readonly lines: readonly (readonly string[])[];
    readonly size: number;
    readonly widths: readonly number[];
  };
  readonly when: string;
  /** "Stops on the way: …", or null for a ride with none between. */
  readonly stops: string | null;
}

/** Where the words go: the route as large as fits, then the day and the stops (item 2). */
export function layOutRide(ride: Ride, locale: Locale): RideLayout {
  const t = createTranslator(locale);
  const room = pictureSize.width - 2 * pictureSize.margin;
  const { from, to, between } = endsOf(ride);
  const [first, last] = [from.name[locale], to.name[locale]];

  let route: RideLayout["route"] | undefined;
  for (let size = 76; size >= 56 && route === undefined; size -= 2) {
    const { width, gap } = arrow(size);
    const total =
      textWidth(first, "route", size) + 2 * gap + width + textWidth(last, "route", size);
    if (total <= room) route = { lines: [[first, last]], size, widths: [total] };
  }
  for (let size = 56; size >= 36 && route === undefined; size -= 2) {
    const { width, gap } = arrow(size);
    const widths = [textWidth(first, "route", size), width + gap + textWidth(last, "route", size)];
    if (widths.every((one) => one <= room) || size === 36) {
      const top = shortened(first, "route", size, room);
      const bottom = shortened(last, "route", size, room - width - gap);
      route = {
        lines: [[top], ["", bottom]],
        size,
        widths: [textWidth(top, "route", size), width + gap + textWidth(bottom, "route", size)],
      };
    }
  }
  if (route === undefined) throw new Error("unreachable: the smallest size always fits");

  const names = between.map((stop) => stop.name[locale]);
  const stopsLine = (shown: readonly string[]) =>
    t("seo.tripStops", {
      stops:
        shown.length === names.length
          ? shown.join(", ")
          : t("seo.tripMoreStops", { stops: shown.join(", "), count: names.length - shown.length }),
    });
  let stops: string | null = null;
  for (let shown = names.length; shown >= 1 && stops === null; shown -= 1) {
    const line = stopsLine(names.slice(0, shown));
    if (textWidth(line, "stops") <= room) stops = line;
  }
  const [firstStop] = names;
  if (stops === null && firstStop !== undefined) {
    // Not even one name fits: shorten it, and keep the count of the others.
    let kept = firstStop;
    while (kept.length > 1 && textWidth(stopsLine([`${kept}…`]), "stops") > room) {
      kept = kept.slice(0, -1);
    }
    stops = stopsLine([`${kept.trimEnd()}…`]);
  }

  return { route, when: capitalised(whenOf(ride, locale, true), locale), stops };
}

// ---------- the scene: mountains with glaciers, hills with lupines, a road ----------

function mountains(width: number, horizon: number, roadY: number, scale: number): string {
  const k = width / 1080;
  const y = (up: number) => (horizon - up * scale).toFixed(1);
  const x = (along: number) => (along * k).toFixed(1);
  let s =
    `<path d="M${x(-40)} ${y(-70)} L${x(120)} ${y(30)} Q${x(170)} ${y(70)} ${x(220)} ${y(40)} L${x(300)} ${y(-10)} ` +
    `Q${x(360)} ${y(10)} ${x(420)} ${y(-20)} L${x(560)} ${y(40)} Q${x(640)} ${y(118)} ${x(760)} ${y(120)} ` +
    `Q${x(880)} ${y(122)} ${x(960)} ${y(50)} L${x(1120)} ${y(-40)} L${x(1120)} ${roadY} L${x(-40)} ${roadY}Z" fill="${scene.mountain}"/>`;
  s +=
    `<path d="M${x(622)} ${y(88)} Q${x(680)} ${y(120)} ${x(760)} ${y(120)} Q${x(850)} ${y(121)} ${x(912)} ${y(84)} ` +
    `Q${x(880)} ${y(70)} ${x(850)} ${y(80)} Q${x(820)} ${y(64)} ${x(790)} ${y(80)} Q${x(760)} ${y(62)} ${x(725)} ${y(80)} ` +
    `Q${x(690)} ${y(64)} ${x(660)} ${y(82)} Q${x(640)} ${y(72)} ${x(622)} ${y(88)}Z" fill="${scene.glacier}"/>`;
  s +=
    `<path d="M${x(97)} ${y(14)} L${x(120)} ${y(30)} Q${x(170)} ${y(70)} ${x(220)} ${y(40)} L${x(236)} ${y(30)} ` +
    `Q${x(214)} ${y(22)} ${x(196)} ${y(32)} Q${x(176)} ${y(16)} ${x(156)} ${y(30)} Q${x(124)} ${y(6)} ${x(97)} ${y(14)}Z" fill="${scene.glacier}"/>`;
  return s;
}

function lupines(points: readonly (readonly [number, number])[], scale: number): string {
  let s = "";
  for (const [x, y] of points) {
    for (const [dx, height] of [
      [-9, 22],
      [0, 30],
      [9, 20],
    ] as const) {
      const h = height * scale;
      const px = x + dx * scale;
      s += `<path d="M${px.toFixed(1)} ${y.toFixed(1)} L${px.toFixed(1)} ${(y - h).toFixed(1)}" stroke="${light.primary}" stroke-width="${(2.4 * scale).toFixed(1)}" stroke-linecap="round"/>`;
      s += `<rect x="${(px - 3.4 * scale).toFixed(1)}" y="${(y - h - 2 * scale).toFixed(1)}" width="${(6.8 * scale).toFixed(1)}" height="${(h * 0.62).toFixed(1)}" rx="${(3.4 * scale).toFixed(1)}" fill="${people.lupine}"/>`;
    }
  }
  return s;
}

function landscape(
  width: number,
  height: number,
  horizon: number,
  roadY: number,
  mountainScale = 0.95,
): string {
  const k = width / 1080;
  const hills = roadY - 70;
  let s = `<circle cx="${(width * 0.915).toFixed(1)}" cy="${(horizon - 50).toFixed(1)}" r="48" fill="${people.sun}"/>`;
  s += mountains(width, horizon, roadY, mountainScale);
  s +=
    `<path d="M${-20 * k} ${hills + 10} Q${140 * k} ${hills - 50} ${330 * k} ${hills - 6} Q${520 * k} ${hills + 30} ${700 * k} ${hills - 24} ` +
    `Q${880 * k} ${hills - 62} ${1100 * k} ${hills - 4} L${1100 * k} ${roadY} L${-20 * k} ${roadY}Z" fill="${people.mossLight}"/>`;
  s += lupines(
    [
      [170 * k, hills + 34],
      [430 * k, hills + 44],
      [900 * k, hills + 30],
    ],
    1.15 * k,
  );
  s += `<rect x="-10" y="${roadY - 22}" width="${width + 20}" height="8" fill="${light.primary}"/>`;
  s += `<rect x="-10" y="${roadY - 16}" width="${width + 20}" height="46" fill="${icelandScene.dark.road}"/>`;
  for (let i = -1; i < width / 96 + 2; i += 1) {
    s += `<rect x="${i * 96 + 20}" y="${roadY + 5}" width="44" height="5" rx="2.5" fill="${light.surface}" opacity="0.85"/>`;
  }
  s += `<rect x="-10" y="${roadY + 30}" width="${width + 20}" height="${height}" fill="${light.primary}"/>`;
  return s;
}

/** A meeting point: a moss pin with a white dot on a grey pole. */
function pin(cx: number, ground: number, height: number): string {
  const pole = height * 0.42;
  const r = height * 0.29;
  const top = ground - pole;
  const head = top - r * 0.9;
  return (
    `<path d="M${cx} ${ground} L${cx} ${(top + r * 0.2).toFixed(1)}" stroke="${light.control}" stroke-width="${(height * 0.07).toFixed(1)}" stroke-linecap="round"/>` +
    `<path d="M${cx} ${(top + r * 0.55).toFixed(1)} C${(cx - r * 0.35).toFixed(1)} ${top.toFixed(1)} ${(cx - r).toFixed(1)} ${(head + r * 0.6).toFixed(1)} ${(cx - r).toFixed(1)} ${head.toFixed(1)} ` +
    `A${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${(cx + r).toFixed(1)} ${head.toFixed(1)} C${(cx + r).toFixed(1)} ${(head + r * 0.6).toFixed(1)} ${(cx + r * 0.35).toFixed(1)} ${top.toFixed(1)} ${cx} ${(top + r * 0.55).toFixed(1)}Z" fill="${light.primary}"/>` +
    `<circle cx="${cx}" cy="${head.toFixed(1)}" r="${(r * 0.42).toFixed(1)}" fill="${light.surface}"/>`
  );
}

/** The car with its wheels on the road, its left bumper at x, and the free-seats tag over its back window. */
function carOnRoad(
  x: number,
  roadY: number,
  width: number,
  tag: string | null,
  tagSize: number = styles.tag.size,
): string {
  const scale = width / carBox.width;
  const height = carBox.height * scale;
  const top = roadY + 8 - (carBox.wheelBottom - carBox.y) * scale;
  let s = "";
  for (const [dy, length] of [
    [62, 70],
    [78, 96],
    [94, 60],
  ] as const) {
    const y = top + (dy - carBox.y) * scale;
    s += `<path d="M${(x - 18 - length).toFixed(1)} ${y.toFixed(1)} L${(x - 18).toFixed(1)} ${y.toFixed(1)}" stroke="${light.control}" stroke-width="2.6" stroke-linecap="round"/>`;
  }
  s += `<svg x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" viewBox="${carBox.x} ${carBox.y} ${carBox.width} ${carBox.height}">${car}</svg>`;
  if (tag !== null) {
    // The arrow's tip at the top of the empty back window.
    const tipX = x + (54 - carBox.x) * scale;
    const tipY = top + (35 - carBox.y) * scale;
    const size = tagSize;
    const w = textWidth(tag, "tag", size) + size * 1.3;
    const h = size * 1.6;
    const right = tipX + 18;
    const y = tipY - 14 - h;
    s += `<rect x="${(right - w).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="${light.primaryEdge}"/>`;
    s += `<rect x="${(right - w).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="${light.primary}"/>`;
    s += `<path d="M${(tipX - 11).toFixed(1)} ${(y + h - 1).toFixed(1)} L${tipX.toFixed(1)} ${(tipY - 1).toFixed(1)} L${(tipX + 11).toFixed(1)} ${(y + h - 1).toFixed(1)}Z" fill="${light.primary}"/>`;
    s += textElement(tag, "tag", right - w / 2, y + h * 0.68, {
      size,
      fill: light.surface,
      anchor: "middle",
    });
  }
  return s;
}

/** PuffinRide's icon and name, side by side, centred on cx. */
function lockup(cx: number, top: number, size: number): string {
  const nameSize = size * 0.6;
  const gap = size * 0.25;
  const total = size + gap + textWidth("PuffinRide", "name", nameSize);
  const left = cx - total / 2;
  return (
    `<defs><clipPath id="icon-corners"><rect width="100" height="100" rx="22.5"/></clipPath></defs>` +
    `<svg x="${left.toFixed(1)}" y="${top}" width="${size}" height="${size}" viewBox="0 0 100 100"><g clip-path="url(#icon-corners)">${icon}</g></svg>` +
    textElement("PuffinRide", "name", left + size + gap, top + size * 0.5 + nameSize * 0.36, {
      size: nameSize,
    })
  );
}

/** A right-pointing arrow, as the app's route arrow, with its left end at x on the line's middle. */
function routeArrow(x: number, middle: number, size: number): string {
  const { width } = arrow(size);
  const head = width * 0.42;
  const stroke = (size * 0.085).toFixed(1);
  return (
    `<path d="M${x.toFixed(1)} ${middle.toFixed(1)} H${(x + width).toFixed(1)} M${(x + width - head).toFixed(1)} ${(middle - head).toFixed(1)} ` +
    `L${(x + width).toFixed(1)} ${middle.toFixed(1)} L${(x + width - head).toFixed(1)} ${(middle + head).toFixed(1)}" ` +
    `fill="none" stroke="${light.primary}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

/** The picture as SVG, 1200 by 630. */
export function rideSvg(ride: Ride, locale: Locale): string {
  const { width: W, height: H } = pictureSize;
  const t = createTranslator(locale);
  const layout = layOutRide(ride, locale);
  const roadY = H - 62;
  const horizon = roadY - 150;
  let s = `<rect width="${W}" height="${H}" fill="${light.background}"/>`;
  s += landscape(W, H, horizon, roadY);
  s += pin(W * 0.1, roadY - 20, 84) + pin(W * 0.9, roadY - 20, 84);
  const carWidth = 330;
  s += carOnRoad(
    W / 2 - carWidth / 2 + 24,
    roadY,
    carWidth,
    ride.bookable ? t("seo.tripFreeSeats") : null,
  );

  s += lockup(W / 2, 30, 44);
  const { lines, size, widths } = layout.route;
  const lineHeight = size * 1.08;
  let baseline = (lines.length === 1 ? 104 : 100) + size * 0.76;
  const { width: arrowWidth, gap } = arrow(size);
  lines.forEach((line, index) => {
    const left = W / 2 - (widths[index] ?? 0) / 2;
    const middle = baseline - size * 0.3;
    const [a = "", b] = line;
    if (b === undefined) {
      s += textElement(a, "route", left, baseline, { size });
    } else if (a === "") {
      s += routeArrow(left, middle, size);
      s += textElement(b, "route", left + arrowWidth + gap, baseline, { size });
    } else {
      s += textElement(a, "route", left, baseline, { size });
      const arrowLeft = left + textWidth(a, "route", size) + gap;
      s += routeArrow(arrowLeft, middle, size);
      s += textElement(b, "route", arrowLeft + arrowWidth + gap, baseline, { size });
    }
    if (index < lines.length - 1) baseline += lineHeight;
  });
  baseline += 52;
  s += textElement(layout.when, "when", W / 2, baseline, { anchor: "middle" });
  if (layout.stops !== null) {
    s += textElement(layout.stops, "stops", W / 2, baseline + 42, {
      anchor: "middle",
      fill: light.textMuted,
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}

/** The picture as a PNG (item 5), drawn off the main thread. */
export async function drawRide(ride: Ride, locale: Locale): Promise<Buffer> {
  return (await renderAsync(rideSvg(ride, locale), renderOptions)).asPng();
}

// ---------- the story: the same ride standing up (spec 28, 3.5) ----------

/**
 * A story's size, the margin words keep from each side, and the top and
 * bottom where Instagram puts its own buttons, which words keep out of.
 */
export const storySize = {
  width: 1080,
  height: 1920,
  margin: 72,
  safeTop: 270,
  safeBottom: 340,
} as const;

/** Where a story's scene is: its road, its horizon, and the top of its highest mountain. */
export const storyScene = (() => {
  const roadY = storySize.height - 280;
  const horizon = roadY - 250;
  const mountainScale = 1.6;
  // The mountains' highest point is 122 above the horizon, before scaling.
  return { roadY, horizon, mountainScale, peak: horizon - 122 * mountainScale } as const;
})();

/** The least room between a story's last line of words and the mountains. */
const aboveMountains = 40;

/**
 * The route's sizes in a story: on one line each from the largest down to
 * `oneLine`, then on two lines each down to the smallest.
 */
const storyRoute = { largest: 110, oneLine: 84, smallest: 60 } as const;
const storyStops = { size: 36, lineHeight: 50, lines: 3 } as const;

export interface StoryLayout {
  /** The route's two ends, one under the other, each on one or two lines, and their size. */
  readonly route: {
    readonly ends: readonly [readonly string[], readonly string[]];
    readonly size: number;
  };
  readonly when: string;
  /** "Stops on the way: …" broken into lines that fit; none for a ride without stops between. */
  readonly stops: readonly string[];
  readonly stopsSize: number;
}

/** Words in lines no wider than `room`, a word too long for a line on its own. */
function wrapped(text: string, style: Style, size: number, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (line !== "" && textWidth(longer, style, size) > room) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/** Where a story's words go: the route as large as fits, the day, then the stops (3.5). */
export function layOutStory(
  ride: Ride,
  locale: Locale,
  { stopLines = storyStops.lines }: { readonly stopLines?: number } = {},
): StoryLayout {
  const t = createTranslator(locale);
  const room = storySize.width - 2 * storySize.margin;
  const { from, to, between } = endsOf(ride);
  const ends = [from.name[locale], to.name[locale]] as const;

  let route: StoryLayout["route"] | undefined;
  for (let size: number = storyRoute.largest; size >= storyRoute.oneLine; size -= 4) {
    if (ends.every((end) => textWidth(end, "route", size) <= room)) {
      route = { ends: [[ends[0]], [ends[1]]], size };
      break;
    }
  }
  const fitsIn = (end: readonly string[], size: number) =>
    end.length <= 2 && end.every((line) => textWidth(line, "route", size) <= room);
  for (let size: number = storyRoute.oneLine; size >= storyRoute.smallest && !route; size -= 4) {
    const lines = ends.map((end) => wrapped(end, "route", size, room));
    if (size === storyRoute.smallest || lines.every((end) => fitsIn(end, size))) {
      // At the smallest size, a third line joins the second, shortened.
      const [first, second] = lines.map(([top = "", ...rest]) =>
        rest.length === 0
          ? [shortened(top, "route", size, room)]
          : [shortened(top, "route", size, room), shortened(rest.join(" "), "route", size, room)],
      );
      route = { ends: [first ?? [], second ?? []], size };
    }
  }
  if (route === undefined) throw new Error("unreachable: the smallest size always fits");

  // A name's own spaces do not break, so lines break between names only.
  const names = between.map((stop) => stop.name[locale].replaceAll(" ", "\u00A0"));
  const stopsLines = (shown: readonly string[]) =>
    wrapped(
      t("seo.tripStops", {
        stops:
          shown.length === names.length
            ? shown.join(", ")
            : t("seo.tripMoreStops", {
                stops: shown.join(", "),
                count: names.length - shown.length,
              }),
      }),
      "stops",
      storyStops.size,
      room,
    );
  const fits = (lines: readonly string[]) =>
    lines.length <= stopLines &&
    lines.every((line) => textWidth(line, "stops", storyStops.size) <= room);
  let stops: string[] = [];
  for (let shown = names.length; shown >= 1 && stops.length === 0; shown -= 1) {
    const lines = stopsLines(names.slice(0, shown));
    if (fits(lines)) stops = lines;
  }
  const [firstStop] = names;
  if (stops.length === 0 && firstStop !== undefined && stopLines > 0) {
    // Not even one name fits: shorten it, and keep the count of the others.
    let kept = firstStop;
    while (kept.length > 1 && !fits(stopsLines([`${kept}…`]))) kept = kept.slice(0, -1);
    stops = stopsLines([`${kept.trimEnd()}…`]);
  }

  return {
    route,
    when: capitalised(whenOf(ride, locale, true), locale),
    stops,
    stopsSize: storyStops.size,
  };
}

/** An arrow pointing down, from `top` to `top + length`, centred on cx. */
function downArrow(cx: number, top: number, length: number, size: number): string {
  const head = length * 0.32;
  const stroke = (size * 0.085).toFixed(1);
  const bottom = top + length;
  return (
    `<path d="M${cx.toFixed(1)} ${top.toFixed(1)} V${bottom.toFixed(1)} M${(cx - head).toFixed(1)} ${(bottom - head).toFixed(1)} ` +
    `L${cx.toFixed(1)} ${bottom.toFixed(1)} L${(cx + head).toFixed(1)} ${(bottom - head).toFixed(1)}" ` +
    `fill="none" stroke="${light.primary}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

/** The quality of the story PuffinRide's Instagram fetches, which takes only JPEG (spec 38, 3.4). */
const pageStoryQuality = 90;

interface StoryLine {
  readonly text: string;
  readonly style: Style;
  readonly size: number;
  /** The baseline, from the top of the words. */
  readonly y: number;
  readonly fill?: string;
}

/** A story's lines of words, each baseline from the top of the words, and where they end. */
function storyWords(
  layout: StoryLayout,
  t: ReturnType<typeof createTranslator>,
  linkInBio: boolean,
): {
  readonly lines: readonly StoryLine[];
  readonly arrowTop: number;
  readonly arrowLength: number;
  readonly size: number;
  readonly bottom: number;
} {
  const { ends, size } = layout.route;
  const lineHeight = size * 1.08;
  const gap = size * 0.34;
  const arrowLength = Math.max(size * 0.8, 60);
  const lines: StoryLine[] = [];
  let baseline = size * 0.76;
  const [from, to] = ends;
  from.forEach((line, index) => {
    if (index > 0) baseline += lineHeight;
    lines.push({ text: line, style: "route", size, y: baseline });
  });
  const arrowTop = baseline + gap;
  baseline += gap + arrowLength + gap + size * 0.76;
  to.forEach((line, index) => {
    if (index > 0) baseline += lineHeight;
    lines.push({ text: line, style: "route", size, y: baseline });
  });
  baseline += 110;
  lines.push({ text: layout.when, style: "when", size: 48, y: baseline });
  baseline += 30;
  for (const line of layout.stops) {
    baseline += storyStops.lineHeight;
    lines.push({
      text: line,
      style: "stops",
      size: layout.stopsSize,
      y: baseline,
      fill: light.textMuted,
    });
  }
  // Where to find the ride: the website, and on PuffinRide's Instagram the
  // link in its bio (spec 38, 3.4).
  baseline += 64;
  if (linkInBio) {
    lines.push({
      text: t("seo.storyLinkInBio"),
      style: "stops",
      size: 34,
      y: baseline,
      fill: light.textMuted,
    });
    baseline += 52;
  }
  const siteSize = 44;
  lines.push({
    text: t("seo.storySite"),
    style: "when",
    size: siteSize,
    y: baseline,
    fill: light.primary,
  });
  return { lines, arrowTop, arrowLength, size, bottom: baseline + siteSize * 0.3 };
}

/**
 * The story as SVG, 1080 by 1920. Under its words, "puffinride.is"; on
 * the story PuffinRide's Instagram posts, "Link in bio" above it, as a
 * story an app makes can have no link sticker (spec 38, 3.4).
 */
export function storySvg(
  ride: Ride,
  locale: Locale,
  { linkInBio = false }: { readonly linkInBio?: boolean } = {},
): string {
  const { width: W, height: H, safeTop } = storySize;
  const { roadY, horizon, mountainScale } = storyScene;
  const t = createTranslator(locale);
  const layout = layOutStory(ride, locale);
  let s = `<rect width="${W}" height="${H}" fill="${light.background}"/>`;
  s += landscape(W, H, horizon, roadY, mountainScale);
  s += pin(W * 0.12, roadY - 20, 120) + pin(W * 0.88, roadY - 20, 120);
  const carWidth = 500;
  s += carOnRoad(
    W / 2 - carWidth / 2 + 36,
    roadY,
    carWidth,
    ride.bookable ? t("seo.tripFreeSeats") : null,
    36,
  );

  s += lockup(W / 2, safeTop + 40, 76);
  // The words moved up as far as they would reach into the mountains,
  // never higher than under the logo; with the longest names and the most
  // stops, a line of stops fewer until they fit (the count says the rest).
  const highest = safeTop + 150;
  let words = storyWords(layout, t, linkInBio);
  for (
    let stopLines = layout.stops.length - 1;
    stopLines >= 0 && words.bottom > storyScene.peak - aboveMountains - highest;
    stopLines -= 1
  ) {
    words = storyWords(layOutStory(ride, locale, { stopLines }), t, linkInBio);
  }
  const { lines, arrowTop, arrowLength, size, bottom } = words;
  const top = Math.min(safeTop + 200, Math.max(highest, storyScene.peak - aboveMountains - bottom));
  s += downArrow(W / 2, top + arrowTop, arrowLength, Math.max(size, 80));
  for (const line of lines) {
    s += textElement(line.text, line.style, W / 2, top + line.y, {
      size: line.size,
      anchor: "middle",
      ...(line.fill === undefined ? {} : { fill: line.fill }),
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
}

/** The story as a PNG, drawn off the main thread. */
export async function drawStory(ride: Ride, locale: Locale): Promise<Buffer> {
  return (await renderAsync(storySvg(ride, locale), renderOptions)).asPng();
}

/** The story PuffinRide's Instagram posts, as a JPEG (spec 38, 3.4). */
export async function drawPageStory(ride: Ride, locale: Locale): Promise<Buffer> {
  const rendered = await renderAsync(storySvg(ride, locale, { linkInBio: true }), renderOptions);
  const { width, height, pixels } = rendered;
  return encodeJpeg({ data: pixels, width, height }, pageStoryQuality).data;
}

/** Letters a file name spells another way: Icelandic ones that have no accent to take off. */
const spelled: Readonly<Record<string, string>> = { ð: "d", þ: "th", æ: "ae", ø: "o", ß: "ss" };

/** The name a saved story gets, from its route: "puffinride-reykjavik-akureyri.png". */
export function storyFileName(ride: Ride, locale: Locale): string {
  const { from, to } = endsOf(ride);
  const words = `${from.name[locale]} ${to.name[locale]}`
    .toLowerCase()
    .replace(/[ðþæøß]/g, (letter) => spelled[letter] ?? letter)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return words === "" ? "puffinride.png" : `puffinride-${words}.png`;
}

/**
 * The pictures of a ride: its link preview, its story (spec 28, 3.5), or
 * the story PuffinRide's Instagram posts (spec 38, 3.4).
 */
export type PictureKind = "preview" | "story" | "pageStory";

const drawers: Readonly<Record<PictureKind, (ride: Ride, locale: Locale) => Promise<Buffer>>> = {
  preview: drawRide,
  story: drawStory,
  pageStory: drawPageStory,
};

export interface RidePictures {
  /**
   * A ride's picture, drawn once and then kept while what it shows stays the
   * same; undefined when as many are being drawn as may be at once.
   */
  picture(ride: Ride, locale: Locale, kind?: PictureKind): Promise<Buffer | undefined>;
}

/**
 * The pictures the API keeps (item 4). A picture takes tens of milliseconds
 * of a small server's processor, and sites read one link many times, so the
 * API keeps the last `capacity` pictures (70 to 140 kB each) and draws at
 * most `drawingAtOnce` at a time.
 */
export function createRidePictures({ capacity = 100, drawingAtOnce = 2 } = {}): RidePictures {
  const kept = new Map<string, Buffer>();
  let drawing = 0;
  return {
    async picture(ride, locale, kind = "preview") {
      const key = [kind, ride.id, ride.board, ride.alight, rideVersion(ride, locale)].join(" ");
      const known = kept.get(key);
      if (known !== undefined) {
        // Most recently used last, so the oldest is first to go.
        kept.delete(key);
        kept.set(key, known);
        return known;
      }
      if (drawing >= drawingAtOnce) return undefined;
      drawing += 1;
      try {
        const png = await drawers[kind](ride, locale);
        kept.set(key, png);
        for (const oldest of kept.keys()) {
          if (kept.size <= capacity) break;
          kept.delete(oldest);
        }
        return png;
      } finally {
        drawing -= 1;
      }
    },
  };
}

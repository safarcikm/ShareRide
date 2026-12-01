import { err, ok, type Result } from "./result.ts";
import { icelandDate } from "./time.ts";

// Numbered flyers (spec 39): every printed copy has a QR code of its own,
// https://puffinride.is/?f=037, which the website counts by number and day
// before it shows the front page. Nothing about the person is counted.

/** The query name on the front page's address that holds a flyer's number (R39.1). */
export const flyerQueryName = "f";

/** The numbers a flyer can have. */
export const flyerNumbers = { min: 1, max: 9999 } as const;

/** The longest note of where a flyer is. */
export const flyerPlaceMaxLength = 80;

/** The days the console's "Last 7 days" covers, today included. */
export const flyerRecentDays = 7;

/** A flyer's number from the address: one to four digits from 1 to 9999, else null. */
export function flyerNumberOf(value: string | null | undefined): number | null {
  if (value === null || value === undefined || !/^[0-9]{1,4}$/.test(value)) return null;
  const number = Number(value);
  return number >= flyerNumbers.min && number <= flyerNumbers.max ? number : null;
}

/** How a number is written on the flyer and in its address: at least three digits. */
export function flyerLabel(number: number): string {
  return String(number).padStart(3, "0");
}

/** The campaign tags Google Analytics reads (spec 23, 3.3), which a flyer's own replace. */
export const campaignTagNames = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

/**
 * The campaign tags the front page gets after a flyer's address is counted
 * (spec 39, 3.3), so Google Analytics sees the flyer for visitors who
 * accept it.
 */
export function flyerCampaignTags(number: number): Readonly<Record<string, string>> {
  return {
    utm_source: "flyer",
    utm_medium: "qr",
    utm_campaign: "flyers",
    utm_content: flyerLabel(number),
  };
}

/** A query as name and value pairs, in order. */
export type QueryPairs = readonly (readonly [string, string])[];

/**
 * The query a flyer's address sends the browser on with (spec 39, 3.3;
 * R39.2): the same values without the number, and, when it was a flyer's
 * number, the flyer's campaign tags in place of any it had.
 */
export function flyerLandingQuery(number: number | null, query: QueryPairs): [string, string][] {
  const replaced = new Set<string>([flyerQueryName]);
  if (number !== null) for (const name of campaignTagNames) replaced.add(name);
  const kept = query
    .filter(([name]) => !replaced.has(name))
    .map(([name, value]): [string, string] => [name, value]);
  return number === null ? kept : [...kept, ...Object.entries(flyerCampaignTags(number))];
}

export interface FlyerPlaceProblem {
  readonly code: "place_too_long";
}

/** The operator's note of where a flyer is, trimmed; null when empty, which removes it. */
export function flyerPlaceOf(text: string): Result<string | null, FlyerPlaceProblem> {
  const place = text.trim();
  if (place === "") return ok(null);
  return place.length > flyerPlaceMaxLength ? err({ code: "place_too_long" }) : ok(place);
}

/** The first day of the console's last 7 days in Iceland, as `2026-11-25`. */
export function flyerRecentFrom(now: Date): string {
  const today = new Date(`${icelandDate(now)}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() - (flyerRecentDays - 1));
  return today.toISOString().slice(0, 10);
}

// Putting flyers up (spec 39, 3.6): the operator's phone, in placing mode,
// opens a scanned flyer's note in the console instead of the front page,
// and that scan is not counted (R39.6).

/**
 * The cookie that puts a browser in placing mode. The console sets it on the
 * operator's press, for the whole site, as "1"; it holds nothing else.
 */
export const flyerPlacingCookie = "sr_placing_flyers";

/** How long placing mode lasts before the browser drops it: a day of putting flyers up. */
export const flyerPlacingHours = 12;

/** The console's Flyers page. */
export const flyerConsolePath = "/admin/flyers";

/** The query on the Flyers page that names the flyer just scanned. */
export const flyerScannedQueryName = "number";

/** Where a scanned flyer's address sends the browser in placing mode. */
export function flyerPlacingPath(number: number): string {
  return `${flyerConsolePath}?${flyerScannedQueryName}=${flyerLabel(number)}`;
}

/** The flyer just scanned, from the Flyers page's query (`?number=037`); null when none. */
export function flyerScannedOf(search: string): number | null {
  for (const pair of search.replace(/^\?/, "").split("&")) {
    const [name, value = ""] = pair.split("=");
    if (name === flyerScannedQueryName) return flyerNumberOf(value);
  }
  return null;
}

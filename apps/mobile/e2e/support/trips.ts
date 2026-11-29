import { expect, type Page } from "@playwright/test";
import { formatDay, type Locale } from "@shareride/i18n";
import { addPhotoBeforePublishing } from "./photo";

// Finding a sample trip through the search, for journeys that book, and
// posting one as a new driver, for journeys that answer requests.

/** The search texts and what to pick, in one language. */
export interface TripSearch {
  readonly fromField: RegExp;
  readonly from: string;
  readonly fromPoint: RegExp;
  readonly toField: RegExp;
  readonly to: string;
  readonly toPoint: RegExp;
  /** The names of the fields that drop down under From and To. */
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly search: string;
  /** The result to open: the earliest that matches. */
  readonly result: RegExp;
}

/** The names on a time's wheel, in one language. */
export interface WheelTexts {
  readonly hour: string;
  readonly minutes: string;
  readonly done: string;
}

export const englishWheel: WheelTexts = { hour: "Hour", minutes: "Minutes", done: "Done" };

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * The field of the time named `label`, by its name and time: "Leaving BSÍ
 * bus terminal at: 09:00" in English, "Brottför frá BSÍ kl. 09:00" in
 * Icelandic.
 */
export const timeField = (page: Page, label: string) =>
  page.getByRole("button", { name: new RegExp(`^${escapeRegExp(label)}:? `, "u") });

/**
 * Opens the wheel of the time named `label`, taps the hour and the minutes
 * of `time` ("09:00") in it, and closes it with Done.
 */
export async function chooseTime(
  page: Page,
  label: string,
  time: string,
  texts: WheelTexts = englishWheel,
) {
  const [hour = "", minute = ""] = time.split(":");
  await timeField(page, label).click();
  await page.getByRole("spinbutton", { name: texts.hour }).getByText(hour, { exact: true }).click();
  await page
    .getByRole("spinbutton", { name: texts.minutes })
    .getByText(minute, { exact: true })
    .click();
  await expect(page.getByRole("spinbutton", { name: texts.hour })).toHaveAttribute(
    "aria-valuetext",
    hour,
  );
  await expect(page.getByRole("spinbutton", { name: texts.minutes })).toHaveAttribute(
    "aria-valuetext",
    minute,
  );
  await page.getByRole("button", { name: texts.done, exact: true }).click();
}

/** Where a point of the price level's track is on the page: `price-handle` or `price-step-80`. */
async function onTrack(page: Page, testId: string) {
  const track = page.getByTestId("price-track").filter({ visible: true });
  await track.scrollIntoViewIfNeeded();
  const box = await track.getByTestId(testId).boundingBox();
  if (box === null) throw new Error(`${testId} is not on show`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Counts the scrolls of the screen on show from now; the count, once asked. */
async function countScrolls(page: Page) {
  const scroll = page.getByTestId("screen-scroll").filter({ visible: true });
  const handle = await scroll.evaluateHandle((element) => {
    const count = { scrolls: 0, top: element.scrollTop };
    element.addEventListener("scroll", () => {
      count.scrolls += 1;
    });
    return count;
  });
  return async () => {
    // A scroll event comes in the frame after the scroll.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    const counted = await handle.jsonValue();
    const top = await scroll.evaluate((element) => element.scrollTop);
    return { scrolls: counted.scrolls, moved: top - counted.top };
  };
}

/** A finger along `points` and off, where the page takes touches; else null. */
async function withFinger(page: Page, points: readonly { x: number; y: number }[]) {
  if (!(await page.evaluate(() => navigator.maxTouchPoints > 0))) return null;
  const cdp = await page.context().newCDPSession(page);
  const [first, ...rest] = points;
  if (first === undefined) return true;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] });
  for (const point of rest) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  return true;
}

/**
 * Drags the price level's handle along its track to the dot of `level`, in
 * small moves as a hand makes them: with a finger where the page takes
 * touches (the phone project), with the mouse elsewhere. The finger strays
 * up and down on the way, and the page must not scroll for it.
 */
export async function dragPriceTo(page: Page, level: number) {
  const from = await onTrack(page, "price-handle");
  const to = await onTrack(page, `price-step-${String(level)}`);
  const moves = 8;
  const points = Array.from({ length: moves + 1 }, (_, index) => ({
    x: from.x + ((to.x - from.x) * index) / moves,
    // Sideways first; then, sliding, the finger strays down a little.
    y: from.y + Math.max(0, index - moves / 2) * 2,
  }));
  const scrolled = await countScrolls(page);
  if ((await withFinger(page, points)) === null) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(point.x, point.y);
    await page.mouse.up();
  }
  expect(await scrolled()).toEqual({ scrolls: 0, moved: 0 });
}

/**
 * Where the page takes touches, a finger that comes down on the price
 * level's track and moves up scrolls the page, and the level stays. Says
 * whether it could be tried.
 */
export async function swipeUpFromPriceTrack(page: Page) {
  const from = await onTrack(page, "price-handle");
  const points = Array.from({ length: 9 }, (_, index) => ({
    x: from.x + index,
    y: from.y - index * 15,
  }));
  const scrolled = await countScrolls(page);
  if ((await withFinger(page, points)) === null) return false;
  const { moved } = await scrolled();
  expect(moved).toBeGreaterThan(0);
  return true;
}

/** Searches the part and opens the trip from the results; returns its ID. */
export async function openTrip(page: Page, search: TripSearch) {
  await page.goto("/search");
  for (const [field, label, typed, point] of [
    [search.fromField, search.fromLabel, search.from, search.fromPoint],
    [search.toField, search.toLabel, search.to, search.toPoint],
  ] as const) {
    await page.getByRole("button", { name: field }).click();
    await page.getByLabel(label, { exact: true }).fill(typed);
    await page.getByRole("button", { name: point }).click();
  }
  await page.getByRole("button", { name: search.search, exact: true }).click();
  await page.getByRole("button", { name: search.result }).first().click();
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]+\?from=\d&to=\d$/);
  const [, id] = /\/trips\/([0-9a-f-]+)/.exec(page.url()) ?? [];
  return id ?? "";
}

/** The text of what has keyboard and screen-reader focus. */
export const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.textContent ?? "");

/** Tomorrow in Iceland, as the calendar names it, and whether it is next month. */
export function tomorrow(locale: Locale) {
  const now = new Date();
  const then = new Date(now.getTime() + 24 * 3600 * 1000);
  const month = (moment: Date) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Atlantic/Reykjavik", month: "numeric" }).format(
      moment,
    );
  return { name: formatDay(then, locale), nextMonth: month(then) !== month(now) };
}

/**
 * Posts Mjódd to N1 Selfoss tomorrow at `departure` as a new driver, in
 * English, keeping the suggested price and seats, with the photo, car and
 * licence added on the way; returns the trip's ID. The stops on the way
 * that the app suggests stay, except those named in `skip`.
 */
export async function postTripToSelfoss(
  page: Page,
  departure: string,
  skip: readonly string[] = [],
  /** The driver has posted before: their photo, car and licence are in place. */
  ready = false,
) {
  await checkTripToSelfoss(page, departure, skip);
  if (ready) return publish(page);
  await addPhotoBeforePublishing(page);
  await page.getByRole("button", { name: "Add a car" }).click();
  await page.getByLabel("Make").fill("Toyota");
  await page.getByLabel("Model").fill("Yaris");
  await page.getByRole("radio", { name: "White" }).click();
  await page.getByRole("button", { name: "Save car" }).click();
  await page.getByRole("button", { name: "Confirm your licence" }).click();
  await page
    .getByRole("checkbox", {
      name: "I declare that I hold a valid driving licence for the cars I drive on PuffinRide",
    })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  return publish(page);
}

/**
 * Offers a ride from Mjódd to Selfoss tomorrow, leaving at `departure`,
 * without the stops named in `skip`, as far as Check and publish.
 */
export async function checkTripToSelfoss(
  page: Page,
  departure: string,
  skip: readonly string[] = [],
) {
  const choose = async (end: "From" | "To", typed: string, card: RegExp) => {
    await page.getByRole("button", { name: new RegExp(`^${end}: `) }).click();
    await page.getByLabel(end, { exact: true }).fill(typed);
    await page.getByRole("button", { name: card }).click();
  };
  await page.goto("/offer");
  await expect(page.getByRole("heading", { name: "Where are you driving?" })).toBeVisible();
  await choose("From", "mjódd", /^Mjódd bus terminal,/);
  await choose("To", "selfo", /^N1 Selfoss,/);
  for (const stop of skip) await page.getByRole("switch", { name: stop }).click();
  await page.getByRole("button", { name: "Choose date and time" }).click();
  const day = tomorrow("en");
  if (day.nextMonth) await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("radio", { name: day.name }).click();
  await chooseTime(page, "Leaving Mjódd bus terminal at", departure);
  await page.getByRole("button", { name: "Choose seats" }).click();
  await page.getByRole("button", { name: "Set your price" }).click();
  await page.getByRole("button", { name: "Check your ride" }).click();
}

/** Publishes the trip under review; its ID. */
async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish ride" }).click();
  await expect(page.getByRole("heading", { name: "Your ride is published" })).toBeVisible();
  const [, id] = /\/drive\/trips\/([0-9a-f-]+)\/published/.exec(page.url()) ?? [];
  return id ?? "";
}

// The words of a post about a ride (spec 28, 3.4; spec 38, 3.3): what and
// where, when, the stops between. Shared by the app's Share this ride and
// the API's posts on PuffinRide's own pages, so both say the same. Never a
// name, the car, a price, a fee or a seat count (R28.2, R38.2).
import { capitalised, formatClock, formatDay } from "./format.ts";
import type { Locale } from "./locales.ts";
import { createTranslator } from "./translator.ts";

export interface RidePostInput {
  /** The ride's stops from the first to the last, each in both languages. */
  readonly stopNames: readonly Readonly<Record<Locale, string>>[];
  /** The planned time at the first stop; a ride without one has no "when" line. */
  readonly departsAt: Date | null;
  readonly bookingMode: "approval" | "instant";
}

/**
 * The ride's lines in one language: "Býð far" for a driver's own post, as
 * drivers start theirs in Icelandic carpool groups, or "Far í boði" for
 * PuffinRide's pages; the day and time; the stops between, if any.
 */
export function rideLines(
  input: RidePostInput,
  locale: Locale,
  opener: "driver" | "page",
): string[] {
  const t = createTranslator(locale);
  const names = input.stopNames.map((stop) => stop[locale]);
  const route = t("search.route", { from: names[0] ?? "", to: names.at(-1) ?? "" });
  const between = names.slice(1, -1);
  const { departsAt } = input;
  return [
    t(opener === "driver" ? "shareRide.post.offer" : "pages.post.offer", { route }),
    ...(departsAt === null
      ? []
      : [
          capitalised(
            t("trip.mine.when", {
              day: formatDay(departsAt, locale),
              time: formatClock(departsAt),
            }),
            locale,
          ),
        ]),
    ...(between.length === 0 ? [] : [t("seo.tripStops", { stops: between.join(", ") })]),
  ];
}

/**
 * A ride's post on PuffinRide's Facebook Page (spec 38, 3.3): the Icelandic
 * lines, the English lines, then where to book in both. The link is the
 * post's own, so Facebook shows the ride's card; it is not in the words.
 */
export function pagePostMessage(input: RidePostInput): string {
  const book = createTranslator("is")(
    input.bookingMode === "approval" ? "pages.post.ask" : "pages.post.book",
  );
  return [...rideLines(input, "is", "page"), "", ...rideLines(input, "en", "page"), "", book].join(
    "\n",
  );
}

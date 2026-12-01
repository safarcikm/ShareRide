import { flyerNumbers, flyerPlaceMaxLength } from "@shareride/domain";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { timestamps } from "./columns.ts";

const numberCheck = (column: AnyPgColumn) =>
  sql`${column} between ${sql.raw(String(flyerNumbers.min))} and ${sql.raw(String(flyerNumbers.max))}`;

/**
 * Scans of the numbered flyers' QR codes (spec 39, 3.4; R39.3): how many
 * times each flyer's address was opened, by day in Iceland. Nothing about
 * the visitor or the request. Like the search log, no `created_at` or
 * `updated_at`, so no row says when in the day a scan was. Kept while the
 * service runs.
 */
export const flyerScans = pgTable(
  "flyer_scans",
  {
    number: integer().notNull(),
    day: date({ mode: "string" }).notNull(),
    scans: integer().notNull(),
  },
  (table) => [
    primaryKey({ name: "flyer_scans_pkey", columns: [table.number, table.day] }),
    check("flyer_scans_number_check", numberCheck(table.number)),
    check("flyer_scans_scans_check", sql`${table.scans} >= 1`),
  ],
);

/**
 * The operator's note of where each numbered flyer is (spec 39, 3.5), such
 * as "Bónus Hella, notice board": places, never people. A row only while
 * there is a note.
 */
export const flyers = pgTable(
  "flyers",
  {
    number: integer().primaryKey(),
    place: text().notNull(),
    ...timestamps,
  },
  (table) => [
    check("flyers_number_check", numberCheck(table.number)),
    check(
      "flyers_place_check",
      sql`char_length(${table.place}) between 1 and ${sql.raw(String(flyerPlaceMaxLength))}`,
    ),
  ],
);

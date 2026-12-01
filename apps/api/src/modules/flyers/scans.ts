import { schema, type Database } from "@shareride/db";
import { flyerLandingQuery, flyerNumbers, icelandDate } from "@shareride/domain";
import { sql } from "drizzle-orm";
import type { Logger } from "../../logger.ts";

const { flyerScans } = schema;

// Scans of the numbered flyers' codes (spec 39, 3.3 and 3.4): one more for
// the flyer's number on today's date in Iceland. Nothing here takes a
// person, an address, a browser or a time of day, so none can reach a row.

export interface FlyerScans {
  /**
   * Counts one scan of a flyer, apart from the answer: this returns at once
   * and never fails. A scan that cannot be written is logged and lost (R39.4).
   */
  record(number: number): void;
  /** Resolves when every scan noted so far is written or lost; for tests and shutdown. */
  idle?(): Promise<void>;
}

export const flyerScanFailed = "a flyer's scan could not be counted";

/**
 * Counts in memory and writes them in one statement, one at a time: while a
 * write runs, new scans add to the next one. So however fast the requests
 * come, the website holds at most one database connection for them, and
 * what waits is a count per number and day, never a queue of writes.
 */
export function createFlyerScans(dependencies: {
  readonly db: Database;
  readonly clock: () => Date;
  readonly logger: Logger;
}): FlyerScans {
  const { db, clock, logger } = dependencies;
  /** Scans not yet written, by day and number. */
  const waiting = new Map<string, { number: number; day: string; scans: number }>();
  let writing: Promise<void> | null = null;

  const write = async () => {
    while (waiting.size > 0) {
      const rows = [...waiting.values()];
      waiting.clear();
      try {
        await db
          .insert(flyerScans)
          .values(rows)
          .onConflictDoUpdate({
            target: [flyerScans.number, flyerScans.day],
            set: { scans: sql`${flyerScans.scans} + excluded.scans` },
          });
      } catch (error) {
        logger.warn({ err: error, scans: rows.length }, flyerScanFailed);
      }
    }
  };

  const start = () => {
    if (writing !== null) return;
    writing = write().finally(() => {
      writing = null;
      // Noted after the last turn of the loop, before this ran.
      if (waiting.size > 0) start();
    });
  };

  return {
    record(number) {
      try {
        // The website passes only flyers' numbers; anything else would spoil the whole write.
        if (!Number.isInteger(number) || number < flyerNumbers.min || number > flyerNumbers.max) {
          return;
        }
        const day = icelandDate(clock());
        const key = `${day}/${String(number)}`;
        const counted = waiting.get(key);
        if (counted === undefined) waiting.set(key, { number, day, scans: 1 });
        else counted.scans += 1;
        start();
      } catch (error) {
        logger.warn({ err: error }, flyerScanFailed);
      }
    },
    async idle() {
      while (writing !== null) await writing;
    },
  };
}

/** Where a flyer's address sends the browser (spec 39, 3.3): the front page, with `flyerLandingQuery`. */
export function flyerLanding(number: number | null, query: URLSearchParams): string {
  const search = new URLSearchParams(flyerLandingQuery(number, [...query])).toString();
  return search === "" ? "/" : `/?${search}`;
}

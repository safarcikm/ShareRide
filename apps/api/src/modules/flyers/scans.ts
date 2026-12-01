import { schema, type Database } from "@shareride/db";
import {
  campaignTagNames,
  flyerCampaignTags,
  flyerQueryName,
  icelandDate,
} from "@shareride/domain";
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

export function createFlyerScans(dependencies: {
  readonly db: Database;
  readonly clock: () => Date;
  readonly logger: Logger;
}): FlyerScans {
  const { db, clock, logger } = dependencies;
  const pending = new Set<Promise<void>>();
  return {
    record(number) {
      const write = (async () => {
        try {
          await db
            .insert(flyerScans)
            .values({ number, day: icelandDate(clock()), scans: 1 })
            .onConflictDoUpdate({
              target: [flyerScans.number, flyerScans.day],
              set: { scans: sql`${flyerScans.scans} + 1` },
            });
        } catch (error) {
          logger.warn({ err: error }, flyerScanFailed);
        }
      })();
      pending.add(write);
      void write.finally(() => pending.delete(write));
    },
    async idle() {
      await Promise.all(pending);
    },
  };
}

/**
 * Where a flyer's address sends the browser (spec 39, 3.3): the front page
 * with the same query, without the number, and with the flyer's campaign
 * tags in place of any it had when the number was a flyer's.
 */
export function flyerLanding(number: number | null, query: URLSearchParams): string {
  const landing = new URLSearchParams(query);
  landing.delete(flyerQueryName);
  if (number !== null) {
    for (const name of campaignTagNames) landing.delete(name);
    for (const [name, value] of Object.entries(flyerCampaignTags(number))) {
      landing.set(name, value);
    }
  }
  const search = landing.toString();
  return search === "" ? "/" : `/?${search}`;
}

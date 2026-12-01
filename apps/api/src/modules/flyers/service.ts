import { schema, type Database } from "@shareride/db";
import {
  err,
  flyerPlaceOf,
  flyerRecentFrom,
  ok,
  type FlyerPlaceProblem,
  type Result,
} from "@shareride/domain";
import { eq, sql } from "drizzle-orm";
import { recordAudit, type AuditEntry } from "../admin/audit.ts";

const { flyerScans, flyers } = schema;

// The console's Flyers page (spec 39, 3.5): each numbered flyer's scans,
// in all and in the last 7 days, and the operator's note of where it is.

export interface FlyerView {
  readonly number: number;
  readonly place: string | null;
  readonly scans: number;
  readonly recentScans: number;
  /** As `2026-12-01`, or null. */
  readonly lastScanOn: string | null;
}

export interface FlyersOverview {
  readonly scans: number;
  readonly recentScans: number;
  readonly recentFrom: string;
  /** The most scanned first, then by number. */
  readonly flyers: readonly FlyerView[];
}

type By = Pick<AuditEntry, "operator" | "request">;

export interface FlyerService {
  overview(): Promise<FlyersOverview>;
  /** Keeps the note of where a flyer is; an empty one removes it. Audited. */
  setPlace(number: number, place: string, by: By): Promise<Result<FlyerView, FlyerPlaceProblem>>;
}

// A type, not an interface: the database's rows are records.
type Row = {
  readonly number: number;
  readonly place: string | null;
  readonly scans: number;
  readonly recent_scans: number;
  readonly last_scan_on: string | null;
};

export function createFlyerService(dependencies: {
  readonly db: Database;
  readonly clock: () => Date;
}): FlyerService {
  const { db, clock } = dependencies;

  type Executor = Pick<Database, "execute">;

  /** Every flyer with scans or a note, or the one asked for; "recent" from that day on. */
  const read = async (
    executor: Executor,
    recentFrom: string,
    only?: number,
  ): Promise<FlyerView[]> => {
    const result = await executor.execute<Row>(sql`
      with counts as (
        select ${flyerScans.number} as number,
               sum(${flyerScans.scans})::int as scans,
               coalesce(sum(${flyerScans.scans}) filter (where ${flyerScans.day} >= ${recentFrom}::date), 0)::int as recent_scans,
               max(${flyerScans.day})::text as last_scan_on
        from ${flyerScans}
        group by ${flyerScans.number}
      )
      select coalesce(counts.number, ${flyers.number}) as number,
             ${flyers.place} as place,
             coalesce(counts.scans, 0) as scans,
             coalesce(counts.recent_scans, 0) as recent_scans,
             counts.last_scan_on
      from counts
      full join ${flyers} on ${flyers.number} = counts.number
      ${only === undefined ? sql`` : sql`where coalesce(counts.number, ${flyers.number}) = ${only}`}
      order by scans desc, number asc
    `);
    return result.rows.map((row) => ({
      number: row.number,
      place: row.place,
      scans: row.scans,
      recentScans: row.recent_scans,
      lastScanOn: row.last_scan_on,
    }));
  };

  return {
    async overview() {
      // One reading of the clock, so the totals and the day they start on agree.
      const recentFrom = flyerRecentFrom(clock());
      const shown = await read(db, recentFrom);
      const sum = (pick: (flyer: FlyerView) => number) =>
        shown.reduce((total, flyer) => total + pick(flyer), 0);
      return {
        scans: sum((flyer) => flyer.scans),
        recentScans: sum((flyer) => flyer.recentScans),
        recentFrom,
        flyers: shown,
      };
    },

    async setPlace(number, text, by) {
      const place = flyerPlaceOf(text);
      if (!place.ok) return err(place.error);
      return db.transaction(async (tx) => {
        // A flyer with no note has no row to lock: two first notes wait for each other here.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('flyers'), ${number}::int)`);
        const [before] = await tx
          .select({ place: flyers.place })
          .from(flyers)
          .where(eq(flyers.number, number));
        const old = before?.place ?? null;
        if (old !== place.value) {
          if (place.value === null) {
            await tx.delete(flyers).where(eq(flyers.number, number));
          } else {
            await tx
              .insert(flyers)
              .values({ number, place: place.value })
              .onConflictDoUpdate({ target: flyers.number, set: { place: place.value } });
          }
          await recordAudit(tx, {
            ...by,
            action: place.value === null ? "flyer.place_removed" : "flyer.place_set",
            subjectType: "flyer",
            subjectId: String(number),
            before: { place: old },
            after: { place: place.value },
          });
        }
        const [view] = await read(tx, flyerRecentFrom(clock()), number);
        return ok(view ?? { number, place: null, scans: 0, recentScans: 0, lastScanOn: null });
      });
    },
  };
}

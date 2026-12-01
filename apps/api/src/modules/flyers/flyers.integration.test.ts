import { adminFlyersRoute, adminSetFlyerPlaceRoute, type AdminFlyers } from "@shareride/contracts";
import { schema } from "@shareride/db";
import { and, eq } from "drizzle-orm";
import { Writable } from "node:stream";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLogger } from "../../logger.ts";
import { startTestApi, type TestApi } from "../../testing.ts";
import { createFlyerScans } from "./scans.ts";

// Numbered flyers (spec 39, 3.4 and 3.5). The test clock starts on Friday
// 13 November 2026, noon.

let api: TestApi;
let cookie: string;
let operatorId: string;
const { flyerScans, flyers, auditLog } = schema;
const day = 24 * 60 * 60 * 1000;

const put = (place: string) => ({
  method: "PUT",
  headers: { cookie, "content-type": "application/json", origin: "https://shareride.test" },
  body: JSON.stringify({ place }),
});
const placePath = (number: string) => adminSetFlyerPlaceRoute.path.replace("{number}", number);

beforeAll(async () => {
  api = await startTestApi();
  const operator = await api.signInOperator();
  cookie = operator.cookie;
  operatorId = operator.userId;
});

afterAll(async () => {
  await api.close();
});

beforeEach(async () => {
  await api.connection.db.delete(flyerScans);
  await api.connection.db.delete(flyers);
});

const scansOf = (clock = () => api.now()) =>
  createFlyerScans({ db: api.connection.db, clock, logger: createLogger({ level: "silent" }) });

async function overview(): Promise<AdminFlyers> {
  const response = await api.request(adminFlyersRoute.path, { headers: { cookie } });
  expect(response.status).toBe(200);
  return (await response.json()) as AdminFlyers;
}

describe("counting a flyer's scans", () => {
  it("adds one to the number's row for today in Iceland, and nothing else (R39.3)", async () => {
    const scans = scansOf();
    scans.record(37);
    scans.record(37);
    scans.record(5);
    await scans.idle?.();
    const rows = await api.connection.db.select().from(flyerScans);
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ number: 37, day: "2026-11-13", scans: 2 });
    expect(rows).toContainEqual({ number: 5, day: "2026-11-13", scans: 1 });
  });

  it("starts a new row on a new day", async () => {
    let now = api.now();
    const scans = scansOf(() => now);
    scans.record(37);
    await scans.idle?.();
    now = new Date(now.getTime() + day);
    scans.record(37);
    await scans.idle?.();
    const rows = await api.connection.db.select().from(flyerScans).where(eq(flyerScans.number, 37));
    expect(rows.map((row) => row.day).sort()).toEqual(["2026-11-13", "2026-11-14"]);
  });

  it("gathers scans that come while a write runs into the next write", async () => {
    const scans = scansOf();
    for (let i = 0; i < 250; i += 1) scans.record(i % 2 === 0 ? 37 : 38);
    await scans.idle?.();
    const rows = await api.connection.db.select().from(flyerScans);
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ number: 37, day: "2026-11-13", scans: 125 });
    expect(rows).toContainEqual({ number: 38, day: "2026-11-13", scans: 125 });
  });

  it("ignores a number outside 1 to 9999", async () => {
    const scans = scansOf();
    for (const number of [0, 10000, 1.5, Number.NaN]) {
      expect(() => {
        scans.record(number);
      }).not.toThrow();
    }
    scans.record(9);
    await scans.idle?.();
    expect(await api.connection.db.select().from(flyerScans)).toEqual([
      { number: 9, day: "2026-11-13", scans: 1 },
    ]);
  });

  it("logs and loses a write the database refuses, and counts the next ones (R39.4)", async () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: "warn",
      destination: new Writable({
        write: (chunk: Buffer, _encoding, callback) => {
          lines.push(chunk.toString());
          callback();
        },
      }),
    });
    let refuse = true;
    const db = new Proxy(api.connection.db, {
      get(target, name, receiver) {
        if (name === "insert" && refuse) {
          refuse = false;
          return () => {
            throw new Error("the database is down");
          };
        }
        return Reflect.get(target, name, receiver) as unknown;
      },
    });
    const scans = createFlyerScans({ db, clock: () => api.now(), logger });
    scans.record(3);
    await scans.idle?.();
    scans.record(3);
    await scans.idle?.();
    expect(lines.join("")).toContain("a flyer's scan could not be counted");
    expect(await api.connection.db.select().from(flyerScans)).toEqual([
      { number: 3, day: "2026-11-13", scans: 1 },
    ]);
  });
});

describe("the console's Flyers page", () => {
  it("needs an operator", async () => {
    expect((await api.request(adminFlyersRoute.path)).status).toBe(401);
    const saved = await api.request(placePath("37"), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ place: "Bónus Hella" }),
    });
    expect(saved.status).toBe(401);
  });

  it("lists each flyer's scans in all and in the last 7 days, the most scanned first", async () => {
    const now = api.now();
    await api.connection.db.insert(flyers).values({ number: 1, place: "Kjarval, Hella" });
    await api.connection.db.insert(flyerScans).values([
      { number: 37, day: "2026-11-01", scans: 4 },
      { number: 37, day: "2026-11-12", scans: 1 },
      { number: 2, day: "2026-11-07", scans: 3 },
      { number: 2, day: "2026-11-13", scans: 2 },
      { number: 90, day: "2026-11-10", scans: 5 },
    ]);
    expect(now.toISOString().slice(0, 10)).toBe("2026-11-13");
    const body = await overview();
    expect(body).toEqual({
      scans: 15,
      recentScans: 11,
      recentFrom: "2026-11-07",
      flyers: [
        { number: 2, place: null, scans: 5, recentScans: 5, lastScanOn: "2026-11-13" },
        { number: 37, place: null, scans: 5, recentScans: 1, lastScanOn: "2026-11-12" },
        { number: 90, place: null, scans: 5, recentScans: 5, lastScanOn: "2026-11-10" },
        { number: 1, place: "Kjarval, Hella", scans: 0, recentScans: 0, lastScanOn: null },
      ],
    });
  });

  it("keeps a note of where a flyer is, shows it with no scans yet, and audits it", async () => {
    const saved = await api.request(placePath("037"), put("  Bónus Hella, notice board "));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      number: 37,
      place: "Bónus Hella, notice board",
      scans: 0,
      recentScans: 0,
      lastScanOn: null,
    });
    expect((await overview()).flyers).toEqual([
      {
        number: 37,
        place: "Bónus Hella, notice board",
        scans: 0,
        recentScans: 0,
        lastScanOn: null,
      },
    ]);

    await api.request(placePath("37"), put("Kjarval, Hella"));
    const entries = await api.connection.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.subjectType, "flyer"), eq(auditLog.subjectId, "37")))
      .orderBy(auditLog.createdAt);
    expect(entries.map((entry) => [entry.action, entry.before, entry.after])).toEqual([
      ["flyer.place_set", { place: null }, { place: "Bónus Hella, notice board" }],
      ["flyer.place_set", { place: "Bónus Hella, notice board" }, { place: "Kjarval, Hella" }],
    ]);
    expect(entries[0]?.operatorUserId).toBe(operatorId);
  });

  it("removes a note when it is empty, and keeps the flyer's scans", async () => {
    await api.connection.db.insert(flyerScans).values({ number: 4, day: "2026-11-13", scans: 1 });
    await api.request(placePath("4"), put("Selfoss"));
    const removed = await api.request(placePath("4"), put("   "));
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({ number: 4, place: null, scans: 1 });
    expect(await api.connection.db.select().from(flyers)).toEqual([]);
    const [entry] = await api.connection.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "flyer.place_removed"), eq(auditLog.subjectId, "4")));
    expect(entry?.after).toEqual({ place: null });
  });

  it("refuses a number outside 1 to 9999 and a note over 80 characters", async () => {
    for (const number of ["0", "10000", "abc"]) {
      const response = await api.request(placePath(number), put("Selfoss"));
      expect(response.status).toBe(400);
    }
    const long = await api.request(placePath("5"), put("a".repeat(81)));
    expect(long.status).toBe(400);
    expect(await api.connection.db.select().from(flyers)).toEqual([]);
  });
});

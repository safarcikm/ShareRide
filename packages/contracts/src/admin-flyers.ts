import { flyerPlaceMaxLength } from "@shareride/domain";
import { z } from "zod";
import { errorResponseSchema } from "./errors.ts";
import { defineRoute } from "./route.ts";

// The console's Flyers page (spec 39, 3.5 and section 6): how often each
// numbered flyer's code was opened, and the operator's note of where it is.

const errors = { schema: errorResponseSchema } as const;

/** A day in Iceland, as `2026-12-01`. */
const daySchema = z.iso.date();

export const adminFlyerSchema = z.object({
  /** 1 to 9999; written with at least three digits on the flyer. */
  number: z.int(),
  /** The operator's note of where it is, or null. */
  place: z.string().nullable(),
  scans: z.int(),
  /** Scans today and the 6 days before, in Iceland. */
  recentScans: z.int(),
  /** The last day it was scanned, or null. */
  lastScanOn: daySchema.nullable(),
});

export type AdminFlyer = z.infer<typeof adminFlyerSchema>;

export const adminFlyersSchema = z.object({
  scans: z.int(),
  recentScans: z.int(),
  /** The first of the last 7 days. */
  recentFrom: daySchema,
  /** Every flyer scanned or with a note: the most scanned first, then by number. */
  flyers: z.array(adminFlyerSchema),
});

export type AdminFlyers = z.infer<typeof adminFlyersSchema>;

export const adminFlyersRoute = defineRoute({
  method: "get",
  path: "/admin/v1/flyers",
  summary: "Each numbered flyer's scans and where it is",
  tags: ["admin", "metrics"],
  auth: "operator",
  responses: {
    200: { description: "The totals and the flyers", schema: adminFlyersSchema },
    401: { description: "operator_unauthenticated", ...errors },
  },
});

export const adminSetFlyerPlaceRoute = defineRoute({
  method: "put",
  path: "/admin/v1/flyers/{number}",
  summary: "Note where a numbered flyer is; an empty note removes it",
  tags: ["admin", "metrics"],
  auth: "operator",
  request: {
    params: z.object({ number: z.string().regex(/^[0-9]{1,4}$/) }),
    body: z.object({
      /** At most 80 characters once trimmed; empty removes the note. */
      place: z.string().max(flyerPlaceMaxLength * 4),
    }),
  },
  responses: {
    200: { description: "The flyer as it is now", schema: adminFlyerSchema },
    400: {
      description: "validation_failed: the number is not 1 to 9999, or the note is too long",
      ...errors,
    },
    401: { description: "operator_unauthenticated", ...errors },
  },
});

import { pageNetworks } from "@shareride/domain";
import { z } from "zod";
import { timestampSchema } from "./common.ts";

/**
 * Where a published ride stands on PuffinRide's Facebook Page and
 * Instagram, for Share this ride (spec 38, 3.2, item 4): `off`, never
 * posted and can be turned on; `due`, to go out at `at`; `posted`, since
 * `at`; `taken_off`, turned off after posting, for good; `none`, the part
 * is left out (both switches off, under 2 hours from leaving and not
 * posted, or given up or skipped on every network).
 */
export const tripPagesStates = ["off", "due", "posted", "taken_off", "none"] as const;

export type TripPagesState = (typeof tripPagesStates)[number];

export const tripPagesSchema = z.object({
  state: z.enum(tripPagesStates),
  /**
   * The networks the line names: those turning it on posts on (`off`), it
   * goes on (`due`), or it went on (`posted`, `taken_off`).
   */
  networks: z.array(z.enum(pageNetworks)),
  /** When it goes out (`due`) or went out (`posted`); null otherwise. */
  at: timestampSchema.nullable(),
  /** The Facebook post's address while it is up, for "See it on Facebook". */
  facebookLink: z.string().nullable(),
});

export type TripPages = z.infer<typeof tripPagesSchema>;

/** What an API that does not say gives: the part is left out. */
export const noTripPages: TripPages = { state: "none", networks: [], at: null, facebookLink: null };

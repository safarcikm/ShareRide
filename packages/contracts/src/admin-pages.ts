import { pageNetworks } from "@shareride/domain";
import { z } from "zod";
import { timestampSchema } from "./common.ts";
import { errorResponseSchema } from "./errors.ts";
import { defineRoute } from "./route.ts";

// How posting new rides on PuffinRide's Facebook Page and Instagram stands,
// for the lines under the console's switches (spec 38, 3.6, items 1 and 3).

const errors = { schema: errorResponseSchema } as const;

export const adminPagesSchema = z.object({
  networks: z.array(
    z.object({
      network: z.enum(pageNetworks),
      /** Whether this server holds what the network needs: the token, and the Instagram account. */
      configured: z.boolean(),
      /** When the last post or story went out; null before the first. */
      lastPostAt: timestampSchema.nullable(),
    }),
  ),
  /** The last problem, as Meta's code and type with the network; null while there was none. */
  lastProblem: z.object({ text: z.string(), at: timestampSchema }).nullable(),
  /** Since when Meta refuses the token and nothing is posted; null while posting works. */
  stoppedAt: timestampSchema.nullable(),
});

export type AdminPages = z.infer<typeof adminPagesSchema>;

export const adminPagesRoute = defineRoute({
  method: "get",
  path: "/admin/v1/pages",
  summary: "How posting new rides on PuffinRide's Facebook and Instagram stands",
  tags: ["admin"],
  auth: "operator",
  responses: {
    200: {
      description: "The networks, the last posts and the last problem",
      schema: adminPagesSchema,
    },
    401: { description: "operator_unauthenticated", ...errors },
  },
});

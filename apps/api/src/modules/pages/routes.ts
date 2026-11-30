import type { OpenAPIHono } from "@hono/zod-openapi";
import { adminPagesRoute, type AdminPages } from "@shareride/contracts";
import { schema, type Database } from "@shareride/db";
import { pageNetworks, type PageNetwork } from "@shareride/domain";
import { eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../context.ts";
import { toOpenApiRoute } from "../../openapi.ts";

const { pagePostingState } = schema;

const iso = (date: Date | null) => (date === null ? null : date.toISOString());

/**
 * The console's lines under the Facebook and Instagram switches (spec 38,
 * 3.6, items 1 and 3): which networks this server can post on, when the
 * last post went out on each, the last problem and the stop.
 */
export function registerPagesAdminRoutes(
  app: OpenAPIHono<AppEnv>,
  dependencies: {
    readonly db: Database;
    readonly pagesConfigured: Readonly<Record<PageNetwork, boolean>>;
    readonly requireOperator: MiddlewareHandler<AppEnv>;
  },
): void {
  const { db, pagesConfigured, requireOperator } = dependencies;

  app.openapi(toOpenApiRoute(adminPagesRoute, requireOperator), async (c) => {
    const [state] = await db.select().from(pagePostingState).where(eq(pagePostingState.id, 1));
    const last = {
      facebook: state?.lastPostedFacebookAt ?? null,
      instagram: state?.lastPostedInstagramAt ?? null,
    };
    const answer: AdminPages = {
      networks: pageNetworks.map((network) => ({
        network,
        configured: pagesConfigured[network],
        lastPostAt: iso(last[network]),
      })),
      lastProblem:
        state === undefined || state.lastProblem === null || state.lastProblemAt === null
          ? null
          : { text: state.lastProblem, at: state.lastProblemAt.toISOString() },
      stoppedAt: iso(state?.stoppedAt ?? null),
    };
    return c.json(answer, 200);
  });
}

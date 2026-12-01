import type { OpenAPIHono } from "@hono/zod-openapi";
import { adminFlyersRoute, adminSetFlyerPlaceRoute } from "@shareride/contracts";
import { flyerNumberOf, flyerPlaceMaxLength } from "@shareride/domain";
import type { Context, MiddlewareHandler } from "hono";
import { operatorOf, type AppEnv } from "../../context.ts";
import { errorResponse } from "../../errors.ts";
import { toOpenApiRoute, validated } from "../../openapi.ts";
import { auditRequestOf } from "../admin/audit.ts";
import type { FlyerService } from "./service.ts";

export interface FlyerAdminRoutesDependencies {
  readonly flyers: FlyerService;
  readonly requireOperator: MiddlewareHandler<AppEnv>;
  readonly clientAddress: (c: Context) => string;
}

/** The console's Flyers routes under /admin/v1 (spec 39, 3.5 and section 6). */
export function registerFlyerAdminRoutes(
  app: OpenAPIHono<AppEnv>,
  dependencies: FlyerAdminRoutesDependencies,
): void {
  const { flyers, requireOperator, clientAddress } = dependencies;

  app.openapi(toOpenApiRoute(adminFlyersRoute, requireOperator), async (c) => {
    const overview = await flyers.overview();
    return c.json({ ...overview, flyers: [...overview.flyers] }, 200);
  });

  app.openapi(toOpenApiRoute(adminSetFlyerPlaceRoute, requireOperator), async (c) => {
    const params = validated(c, "param", adminSetFlyerPlaceRoute.request.params);
    const { place } = validated(c, "json", adminSetFlyerPlaceRoute.request.body);
    const number = flyerNumberOf(params.number);
    if (number === null) {
      return errorResponse(c, 400, "validation_failed", "A flyer's number is 1 to 9999.", {
        details: [{ path: "number", issue: "out_of_range" }],
      });
    }
    const { userId, sessionId } = operatorOf(c);
    const saved = await flyers.setPlace(number, place, {
      operator: { userId, sessionId },
      request: auditRequestOf(c, clientAddress),
    });
    if (!saved.ok) {
      return errorResponse(
        c,
        400,
        "validation_failed",
        `A note takes at most ${String(flyerPlaceMaxLength)} characters.`,
        { details: [{ path: "place", issue: "too_long" }] },
      );
    }
    return c.json(saved.value, 200);
  });
}

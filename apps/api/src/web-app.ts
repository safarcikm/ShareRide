import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { finishProviderSignInRoute } from "@shareride/contracts";
import {
  flyerNumberOf,
  flyerPlacingCookie,
  flyerPlacingPath,
  flyerQueryName,
  providerReturnPath,
} from "@shareride/domain";
import { aboutPage } from "@shareride/i18n";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { isConsolePath } from "./admin-app.ts";
import {
  appLinkLocation,
  appLinkPath,
  withAppleAppBanner,
  type ListedAppStores,
} from "./app-promotion.ts";
import type { AppEnv } from "./context.ts";
import type { Co2SettingsSource } from "./modules/co2/figures.ts";
import { flyerLanding } from "./modules/flyers/scans.ts";
import type { FindRide } from "./modules/search/link-preview.ts";
import {
  fillPage,
  isListed,
  noIndex,
  notIndexed,
  pageHead,
  type FindContent,
  type FindSubject,
  type SearchEngines,
} from "./search-engines.ts";

const isApiPath = (path: string) =>
  path === "/v1" ||
  path.startsWith("/v1/") ||
  path === "/admin/v1" ||
  path.startsWith("/admin/v1/");

/** Expo puts content-hashed bundles here, so they never change. */
const isHashed = (path: string) => path.startsWith("/_expo/static/");

/**
 * A request for a file rather than a screen: under the export's folders, or
 * a name with an extension. A missing one gets a 404, not the page, so a tab
 * still running an old version fails clearly when it asks for a removed
 * bundle.
 */
const isFilePath = (path: string) =>
  path.startsWith("/_expo/") ||
  path.startsWith("/assets/") ||
  (path.split("/").at(-1) ?? "").includes(".");

/** Google Analytics on the website, asked about before it loads (spec 23, ADR 0045). */
export interface Analytics {
  /** The web stream's measurement ID, such as G-ABC123XYZ9. */
  readonly googleMeasurementId: string;
}

/** Where Google's tag comes from, and where it sends page views (Google's list for GA4). */
const googleTag = "https://*.googletagmanager.com";
const googleAnalyticsHosts = [
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  googleTag,
].join(" ");

/**
 * The web app loads only its own files and calls only its own origin, plus
 * Sentry's EU region for error reports (ADR 0020). Styles may be inline
 * because React Native Web writes them at run time. Images may also come
 * from photo storage (ADR 0022). On a site with Google Analytics, its tag
 * may load and send page views; the app loads it only after the visitor
 * accepts (spec 23, R23.1).
 */
export const webContentSecurityPolicy = (photoOrigin: string | null = null, analytics = false) => {
  const google = (sources: string) => (analytics ? `${sources} ${googleAnalyticsHosts}` : sources);
  return [
    "default-src 'self'",
    analytics ? `script-src 'self' ${googleTag}` : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    google(
      photoOrigin === null
        ? "img-src 'self' data: blob:"
        : `img-src 'self' data: blob: ${photoOrigin}`,
    ),
    "font-src 'self' data:",
    // Google's tag may also send to a google.com address (Google's current list).
    analytics
      ? `${google("connect-src 'self' https://*.ingest.de.sentry.io")} https://*.google.com`
      : "connect-src 'self' https://*.ingest.de.sentry.io",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
};

/**
 * The opener policy of an answer, where it is not the secure headers'
 * `same-origin` (ADR 0034). Google's and Apple's sign-in runs in a pop-up
 * on the web, which hands its answer to the page that opened it, so the two
 * must stay linked: the pop-up's pages here (the start, the callbacks, the
 * stand-in's page, then the web app's sign-in/return) have no policy, and
 * the web app's other pages let the pop-ups they open keep the link. The
 * rest of the API and the console keep `same-origin`.
 */
export function openerPolicyFor(path: string): "unsafe-none" | "same-origin-allow-popups" | null {
  if (path.startsWith("/v1/auth/oauth/") && path !== finishProviderSignInRoute.path) {
    return "unsafe-none";
  }
  if (isApiPath(path) || isConsolePath(path)) return null;
  return path === `/${providerReturnPath}` ? "unsafe-none" : "same-origin-allow-popups";
}

/** Lets serveStatic report a miss instead of running another handler. */
const reportMiss = () => Promise.resolve();

export type WebApp = (c: Context<AppEnv, string>) => Promise<Response | undefined>;

/** The exported page, or undefined when the export has none. */
async function readPage(root: string): Promise<string | undefined> {
  try {
    return await readFile(join(root, "index.html"), "utf8");
  } catch {
    return undefined;
  }
}

/**
 * Serves the exported web app (`expo export --platform web`) on the API's own
 * origin, so the refresh cookie stays first-party (ADR 0018). It answers only
 * reads that no API route took: files come from the export, and any other
 * path outside /v1 that names a screen gets the app's page, whose router
 * shows it, with its head filled for the language asked for (spec 23, 3.6).
 * Returns undefined for everything else, which gets the API's 404.
 * Running after the routes, not as a route, keeps API route names in logs.
 * Which answers search engines may index is the app's middleware's to say
 * (spec 23, R23.6; trip pages, R4.6, add a robots tag of their own too);
 * this adds one for a meeting point or place that is not listed (3.6), and
 * answers 404 for one the page cannot find (3.12, item 2).
 * A shared ride's page gets its own link preview (3.10), and each public
 * page its text for readers that do not run the app (3.11). While the App
 * Store's page is public, every page carries Apple's banner, and `/app`
 * sends each phone to its store (spec 35, 3.3 and 3.7). A numbered
 * flyer's code is counted, then sent on to the front page (spec 39, 3.3);
 * in placing mode it opens the flyer in the console, uncounted (3.6).
 */
export function createWebApp(
  root: string,
  photoOrigin: string | null = null,
  searchEngines: SearchEngines = notIndexed,
  analytics: Analytics | null = null,
  findSubject?: FindSubject,
  findRide?: FindRide,
  co2Settings?: Co2SettingsSource,
  listedStores: ListedAppStores = () => Promise.resolve([]),
  findContent?: FindContent,
  countFlyerScan?: (number: number) => void,
): WebApp {
  const contentSecurityPolicy = webContentSecurityPolicy(photoOrigin, analytics !== null);
  const files = serveStatic<AppEnv>({ root });

  return async (c) => {
    const read = c.req.method === "GET" || c.req.method === "HEAD";
    // The console's paths are never the app's, even when the console is not
    // built: a setup link must not open the public web app (ADR 0028).
    if (!read || isApiPath(c.req.path) || isConsolePath(c.req.path)) return undefined;
    // Set before serving: serveStatic builds its response straight away.
    c.header("Content-Security-Policy", contentSecurityPolicy);
    c.header(
      "Cache-Control",
      isHashed(c.req.path) ? "public, max-age=31536000, immutable" : "no-cache",
    );
    if (isFilePath(c.req.path)) {
      const file = await files(c, reportMiss);
      if (file instanceof Response) return file;
      // A missing file's 404 may not be kept as if it were a bundle.
      c.header("Cache-Control", "no-cache");
      return undefined;
    }
    // About took the old Terms, rules and privacy page's place (spec 30,
    // 3.2): a saved or indexed link to it lands there, its language kept.
    if (c.req.path === "/legal") {
      const query = new URL(c.req.url).search;
      return c.redirect(`/about${query}`, 301);
    }
    // The QR code's address: each phone to its store, anyone else to About
    // (spec 35, 3.7). It depends on the browser and the switches, so it is
    // never kept.
    if (c.req.path === appLinkPath) {
      c.header("Cache-Control", "no-store");
      c.header("Vary", "User-Agent");
      const location = appLinkLocation(
        c.req.header("user-agent") ?? null,
        await listedStores(),
        c.req.query("lang") ?? null,
      );
      return c.redirect(location, 302);
    }
    // A numbered flyer's code, the front page with `f` (spec 39, 3.3): a GET
    // counts one scan of its number, then the browser goes on to the front
    // page with the flyer's campaign tags, so a reload does not count again.
    if (c.req.path === "/" && c.req.query(flyerQueryName) !== undefined) {
      const query = new URL(c.req.url).searchParams;
      const number = flyerNumberOf(query.get(flyerQueryName));
      c.header("Cache-Control", "no-store");
      c.header("X-Robots-Tag", noIndex);
      // The operator's phone putting flyers up: the flyer's note in the
      // console, and the operator's own scan is not counted (R39.6).
      if (number !== null && getCookie(c, flyerPlacingCookie) === "1") {
        return c.redirect(flyerPlacingPath(number), 302);
      }
      if (number !== null && c.req.method === "GET") countFlyerScan?.(number);
      return c.redirect(flyerLanding(number, query), 302);
    }
    // A screen, the front page too: the page with its head filled, never the
    // export's index.html as it is.
    const html = await readPage(root);
    if (html === undefined) return undefined;
    const subject = await findSubject?.(c.req.path);
    // A shared ride's address gets a link preview of its own (spec 23, 3.10).
    const ride = await findRide?.(c.req.path, (name) => c.req.query(name));
    // A meeting point or place the sitemap does not list stays out of the
    // index; one the page cannot find answers 404, not a soft 404 (3.12, item 2).
    const listed = isListed(subject);
    if (!listed) c.header("X-Robots-Tag", noIndex);
    // About's section on the CO2 a shared ride saves says the value in force (spec 34, 3.9).
    const gramsPerCarKm =
      c.req.path === aboutPage.path ? ((await co2Settings?.())?.gramsPerCarKm ?? 0) : 0;
    // What the page shows from the database, for its text (spec 23, 3.11).
    const content = listed ? await findContent?.(c.req.path) : undefined;
    const head = pageHead(
      {
        path: c.req.path,
        lang: c.req.query("lang") ?? null,
        acceptLanguage: c.req.header("accept-language") ?? null,
        facebookLocale: c.req.header("x-facebook-locale") ?? c.req.query("fb_locale") ?? null,
      },
      searchEngines,
      subject,
      ride,
      { gramsPerCarKm, content, countsVisits: analytics !== null },
    );
    if (head.fromBrowser) c.header("Vary", "Accept-Language, X-Facebook-Locale");
    const page = fillPage(html, head);
    // Apple's banner while the App Store's page is public (spec 35, 3.3).
    const stores = await listedStores();
    const pathname = new URL(c.req.url).pathname;
    return c.html(
      stores.includes("app_store") ? withAppleAppBanner(page, pathname) : page,
      subject?.kind === "notFound" ? 404 : 200,
    );
  };
}

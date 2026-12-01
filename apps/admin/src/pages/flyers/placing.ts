import { flyerPlacingCookie, flyerPlacingHours } from "@shareride/domain";

// Placing mode (spec 39, 3.6): a cookie in this browser that the website's
// front page reads, so a scanned flyer's address opens its note here and
// the operator's own scan is not counted (R39.6). It holds only "1".
// Host-only and with a relative redirect, it works while the console is on
// the website's own host (ADR 0028); see the spec before moving the console.

/** Whether this browser is putting flyers up. */
export function placingFlyers(): boolean {
  return document.cookie.split(";").some((part) => part.trim() === `${flyerPlacingCookie}=1`);
}

/**
 * The cookie that starts placing mode for the whole site, for
 * `flyerPlacingHours`, or stops it. Lax, so the browser sends it when the
 * phone's camera opens a flyer's address; Secure where the site is https.
 */
export function placingCookie(on: boolean, secure: boolean): string {
  const value = on
    ? `1; Path=/; Max-Age=${String(flyerPlacingHours * 60 * 60)}`
    : "; Path=/; Max-Age=0";
  return `${flyerPlacingCookie}=${value}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Starts or stops placing mode in this browser. */
export function setPlacingFlyers(on: boolean): void {
  document.cookie = placingCookie(on, window.location.protocol === "https:");
}

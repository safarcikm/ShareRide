import { flyerPlacingCookie, flyerPlacingHours } from "@shareride/domain";

// Placing mode (spec 39, 3.6): a cookie in this browser that the website's
// front page reads, so a scanned flyer's address opens its note here and
// the operator's own scan is not counted (R39.6). It holds only "1".

/** Whether this browser is putting flyers up. */
export function placingFlyers(): boolean {
  return document.cookie.split(";").some((part) => part.trim() === `${flyerPlacingCookie}=1`);
}

/** Starts placing mode for the whole site, for `flyerPlacingHours`, or stops it. */
export function setPlacingFlyers(on: boolean): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = on
    ? `${flyerPlacingCookie}=1; Path=/; Max-Age=${String(flyerPlacingHours * 60 * 60)}; SameSite=Lax${secure}`
    : `${flyerPlacingCookie}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

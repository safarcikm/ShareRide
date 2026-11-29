// PuffinRide's own pages that new rides are posted on (spec 38; ADR 0058):
// its Facebook Page and its Instagram account, and where each post stands.

export const pageNetworks = ["facebook", "instagram"] as const;
export type PageNetwork = (typeof pageNetworks)[number];

export function isPageNetwork(value: string): value is PageNetwork {
  return (pageNetworks as readonly string[]).includes(value);
}

/**
 * Where one ride's post on one network stands: due until it goes up (or is
 * cancelled by the driver, skipped or given up), posted, then removed (a
 * Facebook post only: an app cannot remove a story, spec 38, 1.1).
 */
export const pagePostStatuses = [
  "due",
  "posted",
  "removed",
  "cancelled",
  "skipped",
  "given_up",
] as const;
export type PagePostStatus = (typeof pagePostStatuses)[number];

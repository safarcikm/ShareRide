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

/**
 * The networks rides are posted on now (spec 38, 3.2, item 2; 3.6, item
 * 1): the console's switch is on and the server holds that network's keys.
 * The box on Check and publish names only these.
 */
export function pageNetworksOn(
  values: { readonly post_rides_facebook: number; readonly post_rides_instagram: number },
  configured: Readonly<Record<PageNetwork, boolean>>,
): PageNetwork[] {
  const on: Record<PageNetwork, boolean> = {
    facebook: values.post_rides_facebook === 1,
    instagram: values.post_rides_instagram === 1,
  };
  return pageNetworks.filter((network) => on[network] && configured[network]);
}

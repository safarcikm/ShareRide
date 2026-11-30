import { pagePostTimes, tooLateToPost } from "./limits.ts";
import type { PageNetwork, PagePostStatus } from "./networks.ts";

/**
 * A ride as Find shows it (spec 38, 3.1, item 3), and the networks its
 * driver chose (R38.1). `shown` is published, not left, and a driver who is
 * shown and not suspended; `bookable`, a seat free on one stretch at least,
 * as Find lists a ride only for a part with a free seat.
 */
export interface RideAsFindShowsIt {
  readonly shown: boolean;
  readonly bookable: boolean;
  /** The planned time at the first stop. */
  readonly departsAt: Date;
  readonly chosen: readonly PageNetwork[];
}

/** One ride's post on one network, as its row holds it. */
export interface PagePostState {
  readonly network: PageNetwork;
  readonly status: PagePostStatus;
  readonly dueAt: Date;
  /** After a failed try, when to try again. */
  readonly nextTryAt: Date | null;
  /** The posted words' hash, to see when they change (3.5). */
  readonly wordsHash: string | null;
}

export interface PagePostFacts {
  /** The console's switch for the post's network (3.6). */
  readonly switchOn: boolean;
  /** Stories posted in the last 24 hours (3.4). */
  readonly storiesInLastDay: number;
  /** The hash of the words the post would have now. */
  readonly wordsHash: string;
}

export type PagePostStep =
  | { readonly kind: "wait" }
  | { readonly kind: "post" }
  | { readonly kind: "change" }
  | { readonly kind: "remove" }
  | {
      readonly kind: "skip";
      readonly reason: "too_late" | "not_shown" | "full" | "switch_off" | "daily_limit";
    }
  | { readonly kind: "cancel" }
  | { readonly kind: "none" };

const done: ReadonlySet<PagePostStatus> = new Set(["removed", "cancelled", "skipped", "given_up"]);

/**
 * What to do now with one ride's post on one network (spec 38, 3.1 and
 * 3.5): post it when due and every rule holds, change a Facebook post whose
 * words changed, remove one whose ride Find no longer shows, has left or
 * was taken off. `ride` is null once the trip's data are gone. A story is
 * never changed or removed: an app cannot (1.1). The console's switch
 * stops new posts only; posts that are up stay (3.6, item 2).
 */
export function pagePostStep(
  post: PagePostState,
  ride: RideAsFindShowsIt | null,
  now: Date,
  facts: PagePostFacts,
): PagePostStep {
  if (done.has(post.status)) return { kind: "none" };
  if (post.nextTryAt !== null && post.nextTryAt > now) return { kind: "wait" };
  if (post.status === "posted") {
    if (post.network !== "facebook") return { kind: "none" };
    if (
      ride === null ||
      !ride.shown ||
      now >= ride.departsAt ||
      !ride.chosen.includes(post.network)
    ) {
      return { kind: "remove" };
    }
    return post.wordsHash === facts.wordsHash ? { kind: "none" } : { kind: "change" };
  }
  if (ride !== null && !ride.chosen.includes(post.network)) return { kind: "cancel" };
  if (now < post.dueAt) return { kind: "wait" };
  if (ride === null || !ride.shown) return { kind: "skip", reason: "not_shown" };
  // Not taken down once up: a ride is posted once (R38.4 lists the removals).
  if (!ride.bookable) return { kind: "skip", reason: "full" };
  if (!facts.switchOn) return { kind: "skip", reason: "switch_off" };
  if (tooLateToPost(ride.departsAt, now)) return { kind: "skip", reason: "too_late" };
  if (post.network === "instagram" && facts.storiesInLastDay >= pagePostTimes.storiesPerDay) {
    return { kind: "skip", reason: "daily_limit" };
  }
  return { kind: "post" };
}

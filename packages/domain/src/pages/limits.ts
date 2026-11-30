// The times and limits of posting rides on PuffinRide's pages (spec 38).

export const pagePostTimes = {
  /** A ride is due on the pages this long after it is published (3.1). */
  delayMinutes: 15,
  /** …or this long after its driver turns posting on later (3.2, item 4). */
  laterMinutes: 1,
  /** Never posted when it leaves sooner than this after the post is due (R38.3). */
  leadHours: 2,
  /** Stories in any 24 hours, under Instagram's 50 (3.4). */
  storiesPerDay: 40,
  /** A failed post is tried again after these minutes, then given up (3.6, item 4). */
  tries: [1, 5, 30, 120],
  /** A removal keeps being tried this often after those (3.5). */
  removalEveryMinutes: 60,
  /** A removal failing this long goes to the operator to do by hand (3.5). */
  removalHandOverHours: 24,
  /** How long Instagram shows a story. */
  storyLifeHours: 24,
} as const;

const minute = 60_000;

/**
 * When to try again after `attempts` failed tries: the waits of 3.6, then
 * null for a post (given up) and once an hour for a removal, which keeps
 * being tried (3.5).
 */
export function nextTryAt(attempts: number, now: Date, removing: boolean): Date | null {
  const wait =
    pagePostTimes.tries[attempts - 1] ?? (removing ? pagePostTimes.removalEveryMinutes : null);
  return wait === null ? null : new Date(now.getTime() + wait * minute);
}

/** Whether a removal failing since `failingSince` is now the operator's to do by hand. */
export function handOverDue(failingSince: Date, now: Date): boolean {
  return now.getTime() - failingSince.getTime() >= pagePostTimes.removalHandOverHours * 60 * minute;
}

/** Whether a ride leaving at `departsAt` leaves too soon to be posted now (R38.3). */
export function tooLateToPost(departsAt: Date, now: Date): boolean {
  return departsAt.getTime() - now.getTime() < pagePostTimes.leadHours * 60 * minute;
}

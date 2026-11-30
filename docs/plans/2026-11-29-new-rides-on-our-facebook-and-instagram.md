# New rides on PuffinRide's Facebook Page and Instagram Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** each new ride becomes a post on PuffinRide's Facebook Page and a
story on PuffinRide's Instagram 15 minutes after it is published, unless
its driver unticks the box, and the Facebook post goes when the ride is
cancelled, leaves or is taken off.

**Architecture:** What to do with each post (post, change, remove, wait,
skip, give up) is one pure function in a new domain folder,
`packages/domain/src/pages/`, fed the ride as Find sees it, the post's row
and the switches. The driver's choice is a column on `trips`; each ride and
network has a `page_posts` row. A job in the API, every minute, loads what
is due or up, asks the domain what to do and calls Meta through a small
`PagePublisher` port (Graph API with `fetch`, a fake in tests), keeping
the state on the row. The words come from one builder in
`packages/i18n`, shared with spec 28's post text; the story is spec 28's
picture with "Hlekkur í prófíl", encoded as JPEG with `jpeg-js`.

**Tech Stack:** TypeScript domain package (Vitest), Hono, zod and Drizzle
(API, PostgreSQL 18), `@resvg/resvg-js` and `jpeg-js` 0.4.4, Expo with
React Native Web (app, Jest and RNTL 14), React with Vite (console).

**Spec:** [spec 38](../specs/2026-11-29-new-rides-on-our-facebook-and-instagram.md),
with [ADR 0058](../decisions/0058-post-new-rides-through-metas-graph-api.md)
(Accepted). Builds on [spec 28](../specs/2026-11-25-share-a-ride.md).

## Global Constraints

- What is posted holds the route, its meeting points, the day, the time and
  the link or address, never a name, a photo, the car, a price, a fee, a
  payment or a seat count (R38.2, R28.2). A test asserts it for every
  post's words and picture.
- A ride is posted only on the networks its driver chose (R38.1): the
  networks the box named when left ticked, or posting turned on later.
  An app that sends no `postOnPages` posts nothing.
- Posted only while Find shows the ride (published, driver shown and not
  suspended), at least **2 hours** before its first departure, once a
  network, due **15 minutes** after publishing or **1 minute** after it is
  turned on later (R38.3).
- At most **40** Instagram stories in any 24 hours.
- Tries after **1, 5, 30 and 120 minutes**, then given up (a post) or
  once an hour (a removal); a removal failing **24 hours** emails the
  operator to remove it by hand.
- Meta error **190** stops all posting until the token changes.
- Settings `post_rides_facebook` and `post_rides_instagram`, switches, off
  by default, group `pages` (ADR 0058, R10.4).
- Only production holds `META_PAGE_ID`, `META_PAGE_TOKEN`,
  `META_INSTAGRAM_ID` (R38.5); no Meta SDK, script or pixel (R28.3).
- The Graph API version is one constant, `graphVersion`, the newest in
  Meta's changelog when built.
- Story JPEG: 1080 × 1920, quality 90, served at
  `/v1/trips/{id}/story.jpg?lang=is`, CORP cross-origin, `no-cache`.
- Times stored UTC, shown in Atlantic/Reykjavik; every app text in `en.ts`
  and `is.ts`; logs hold IDs and Meta's error codes, never a post's words.
- Workspace rules: `.ts` in relative imports, `import type` for types, no
  enums or namespaces.

## Review Focus

1. **A ride edited inside the 15 minutes** so that it leaves under 2 hours
   later, or loses its last bookable part: it is skipped, never posted.
   Test in Task 1 (`skips a ride that now leaves within 2 hours`).
2. **Two API instances during a deploy**: a due row is claimed with
   `for update skip locked`, so one post goes out. Test in Task 8 (`two
   runs at once post once`).
3. **Meta's answer lost after a Facebook post went up**: the job looks for
   a Page post with the ride's link before trying again, so no second post
   and no post it cannot remove. Test in Task 8 (`adopts the post a lost
   answer made`).
4. **The token replaced in Render after error 190**: posting resumes on its
   own, as the stop belongs to the old token's fingerprint. Test in Task 8
   (`resumes once the token changes`).
5. **A ride cancelled while its post call is under way**: the next run
   sees a posted row on a ride Find no longer shows and removes it. Test in
   Task 8 (`removes a post whose ride was cancelled as it went up`).

## Files

| Area | Files |
| ---- | ----- |
| Domain | `packages/domain/src/pages/{networks,steps,limits}.ts` (+ tests), `packages/domain/src/settings/catalogue.ts`, `packages/domain/src/notifications/catalogue.ts` |
| Words | `packages/i18n/src/ride-post.ts` (+ test), `packages/i18n/src/messages/{en,is}.ts`, `apps/mobile/src/sharing/post-text.ts` |
| Database | `packages/db/src/schema/{trips,pages,notifications}.ts`, a migration from `pnpm --filter @shareride/db generate`, `packages/db/src/personal-data.ts` |
| Contracts | `packages/contracts/src/{trips,settings,admin-pages}.ts` |
| API | `apps/api/src/modules/pages/{choice,job,store,notices,routes}.ts` (+ tests), `apps/api/src/platform/{page-publisher,page-publisher-meta,page-publisher-fake}.ts` (+ contract test), `apps/api/src/modules/search/{ride-picture,routes}.ts`, `apps/api/src/modules/trips/{drafts,routes}.ts`, `apps/api/src/modules/notifications/{worker,texts}.ts`, `apps/api/src/{config,server}.ts` |
| App | `apps/mobile/src/app/drive/trips/[id]/review.tsx`, `apps/mobile/src/sharing/{pages-part,share-ride-panel}.tsx`, `apps/mobile/src/__tests__/pages.test.tsx` |
| Console | `apps/admin/src/pages/settings/{page,texts}.tsx` |
| Legal | `packages/db/src/legal/texts/{privacy-v6,terms-v5}.{en,is}.md`, `packages/db/src/legal/published.ts`, `docs/compliance/legal-texts/` |
| Docs | `docs/operations/production.md`, `docs/engineering/operator-console.md`, `docs/compliance/privacy-gdpr.md`, `infra/render/production.yaml`, `.env.example`, `CHANGELOG.md`, `docs/plans/README.md` |

## PR 1: rules, words and switches (`feat(pages): the rules, the words and the switches for posting rides`)

Nothing posts yet: the domain decides, the words exist, the console has
two switches that do nothing until PR 3.

### Task 1: the domain rules

**Files:**

- Create: `packages/domain/src/pages/networks.ts`, `steps.ts`, `limits.ts`
  and their `.test.ts`; export from `packages/domain/src/index.ts`.

**Interfaces:**

- Produces:
  - `pageNetworks = ["facebook", "instagram"] as const`, `type PageNetwork`.
  - `pagePostStatuses = ["due", "posted", "removed", "cancelled", "skipped", "given_up"] as const`, `type PagePostStatus`.
  - `pagePostTimes = { delayMinutes: 15, laterMinutes: 1, leadHours: 2, storiesPerDay: 40, tries: [1, 5, 30, 120], removalEveryMinutes: 60, removalHandOverHours: 24 }`.
  - `interface RideAsFindShowsIt { shown: boolean; departsAt: Date; chosen: readonly PageNetwork[] }` (shown = published, not departed, driver shown and not suspended).
  - `interface PagePostState { network: PageNetwork; status: PagePostStatus; dueAt: Date; attempts: number; nextTryAt: Date | null; postedAt: Date | null; wordsHash: string | null; failingSince: Date | null }`.
  - `type PagePostStep = { kind: "wait" } | { kind: "post" } | { kind: "change" } | { kind: "remove" } | { kind: "skip"; reason: "too_late" | "not_shown" | "switch_off" | "daily_limit" } | { kind: "cancel" } | { kind: "none" }`.
  - `pagePostStep(post: PagePostState, ride: RideAsFindShowsIt | null, now: Date, facts: { switchOn: boolean; storiesInLastDay: number; wordsHash: string }): PagePostStep`, where `ride` is null once the trip's data are gone.
  - `nextTryAt(attempts: number, now: Date, removing: boolean): Date | null` (null: give up).
  - `handOverDue(failingSince: Date, now: Date): boolean` (24 hours).

- [ ] **Step 1: Write the failing tests** in `steps.test.ts`, one `it` each:
  `waits until 15 minutes after publishing`, `posts when due on a chosen network`,
  `skips a ride that now leaves within 2 hours` (due at 10:00, departs 11:59 → `skip too_late`),
  `skips a ride Find no longer shows`, `cancels a due post whose network the driver took back`,
  `skips when the console's switch is off at the due time`,
  `skips a story past 40 in 24 hours` (`storiesInLastDay: 40` → `skip daily_limit`; Facebook unaffected),
  `changes a Facebook post whose words changed` (posted, `wordsHash` differs → `change`; Instagram → `none`),
  `removes a Facebook post when the ride is not shown, has left, or its trip is gone` (`ride` null → `remove`),
  `removes a Facebook post the driver took back`, `never removes a story` (Instagram posted, not shown → `none`),
  `leaves posts up when the console's switch goes off` (posted, `switchOn: false`, shown → `none`),
  `waits for the next try` (`nextTryAt` in the future → `wait`).
  In `limits.test.ts`: `nextTryAt` gives +1, +5, +30, +120 minutes, then null for a post and +60 minutes for a removal; `handOverDue` is false at 23:59 and true at 24:00.

- [ ] **Step 2: Run** `pnpm --filter @shareride/domain test -- pages` and see them fail (no module).

- [ ] **Step 3: Implement** `pagePostStep`, `nextTryAt` and `handOverDue` with the values above.

- [ ] **Step 4: Run** the same command; all pass.

- [ ] **Step 5: Commit** `feat(pages): decide what to post, change and remove for each ride`.

### Task 2: the words

**Files:**

- Create: `packages/i18n/src/ride-post.ts`, `ride-post.test.ts`; export from `index.ts`.
- Modify: `packages/i18n/src/messages/en.ts`, `is.ts` (keys `pages.post.offer`, `pages.post.book`, `pages.post.ask`, and the app's `pages.*` of spec 38, 8); `apps/mobile/src/sharing/post-text.ts` builds its lines with `rideLines`.

**Interfaces:**

- Produces:
  - `interface RidePostInput { stopNames: readonly Readonly<Record<Locale, string>>[]; departsAt: Date; bookingMode: "approval" | "instant" }`.
  - `rideLines(input: RidePostInput, locale: Locale, opener: "driver" | "page"): string[]`: the what-and-where line ("Býð far"/"Offering a ride" for `driver`, "Far í boði"/"Ride on offer" for `page`), when, stops (only if any).
  - `pagePostMessage(input: RidePostInput): string`: Icelandic lines, blank line, English lines, blank line, `pages.post.book` or `pages.post.ask` (spec 38, 3.3).
  - The words' hash is not here: `wordsHashOf(message)` (SHA-256 hex with `node:crypto`) lives in `apps/api/src/modules/pages/store.ts` (Task 5), as i18n runs in the app too.

- [ ] **Step 1: Write the failing tests**: `pagePostMessage` for Reykjavík → Akureyri, Friday 4 December 2026 09:00 UTC, stops Borgarnes and Blönduós, instant, equals the block in spec 38, 3.3 exactly; without stops it has no stops lines; approval ends `Óskaðu eftir sæti · Ask for a seat 👇`; a test that the message never holds a driver's name, `kr`, `ISK` or a digit followed by "sæti"/"seat". The app's `post-text.test.ts` still passes unchanged.
- [ ] **Step 2: Run** `pnpm --filter @shareride/i18n test -- ride-post`; fails.
- [ ] **Step 3: Implement** with `createTranslator`, `formatDay`, `formatClock`, `capitalised`, and keys `trip.mine.when`, `seo.tripStops`, `search.route`. Add the new keys to both message files.
- [ ] **Step 4: Run** `pnpm --filter @shareride/i18n test` and `pnpm --filter @shareride/mobile test -- post-text`; pass.
- [ ] **Step 5: Commit** `feat(pages): the words of a ride's post on PuffinRide's pages`.

### Task 3: the switches

**Files:**

- Modify: `packages/domain/src/settings/catalogue.ts` (group `pages` after `front_page`; `post_rides_facebook`, `post_rides_instagram`, `...offByDefault`), `values.test.ts`; `packages/contracts/src/settings.ts` (`pageNetworks: z.array(z.enum(pageNetworks)).default([])` on the config); `apps/api/src/modules/settings/routes.ts` (config gives the networks whose switch is on **and** whose Meta IDs are configured; a `pagesConfigured` dependency, `{ facebook: false, instagram: false }` until PR 3); `apps/admin/src/pages/settings/texts.ts` and the `admin.settings.*` keys in both message files; `apps/mobile/src/beta/config.tsx` and `apps/mobile/src/testing/app.tsx` (default `pageNetworks: []`).
- Test: `apps/api/src/modules/settings/settings.integration.test.ts`, `apps/admin/src/pages/settings/settings.test.tsx`.

- [ ] **Step 1: Write the failing tests**: the catalogue lists both keys, off by default, in group `pages`; `/v1/config` gives `pageNetworks: []` with the switches on but nothing configured, and `["facebook"]` with Facebook on and configured; the console shows the group "Facebook and Instagram" with "Post new rides on Facebook" and "Post new rides on Instagram".
- [ ] **Step 2: Run** them; fail.
- [ ] **Step 3: Implement.** Console help texts: "Posts each new ride on PuffinRide's Facebook Page 15 minutes after it is published, unless its driver unticked it (spec 38)." and the same for Instagram's story.
- [ ] **Step 4: Run** `pnpm check`; passes.
- [ ] **Step 5: Commit** `feat(pages): two console switches for posting new rides`, then the CHANGELOG line, and open PR 1.

## PR 2: the driver's choice and the story picture (`feat(pages): the driver's choice and the story for Instagram`)

### Task 4: the tables

**Files:**

- Modify: `packages/db/src/schema/trips.ts`: `postOnPages`, a `text[]` column, not null, default empty (`'{}'`), `pagesTakenOffAt: at()`, a check that every value is a network.
- Create: `packages/db/src/schema/pages.ts`:
  - `page_posts`: `id`, `tripId` (nullable, `references trips.id on delete set null`), `network`, `status`, `dueAt`, `metaId`, `metaLink` (the Facebook post's address), `postedAt`, `removedAt`, `attempts` (int, 0), `nextTryAt`, `failingSince`, `lastError` (text, Meta's `code/type` only), `wordsHash`, `handedOverAt`, timestamps; unique `(trip_id, network)`; index on `(status, next_try_at)`; checks on `network` and `status`.
  - `page_posting_state`: one row (`id = 1` check): `stoppedTokenFingerprint`, `stoppedAt`, `lastPostedFacebookAt`, `lastPostedInstagramAt`, `lastProblem`, `lastProblemAt`.
- Modify: `packages/db/src/schema/notifications.ts`: `pagePostId: uuid().references(() => pagePosts.id, { onDelete: "cascade" })` with an index.
- Modify: `packages/db/src/personal-data.ts`: `page_posts` (category `trips_and_bookings`, no person columns, `onDeletion` leave: it holds a trip's ID and Meta's IDs), `page_posting_state` (not personal). The trips' 3-year anonymisation sets `page_posts.trip_id` to null (`apps/api/src/modules/privacy/old-trips.ts`).
- Generate the migration: `pnpm --filter @shareride/db generate`.

- [ ] **Step 1: Write the failing tests**: the personal data columns test (`packages/db`) fails until both tables are listed; an integration test in `old-trips.integration.test.ts`, `anonymising a trip leaves its owed Facebook removal without the trip`.
- [ ] **Step 2: Run** `pnpm --filter @shareride/db test` and that integration test; fail.
- [ ] **Step 3: Implement** the schema, the catalogue rows and the anonymisation line; generate the migration and read its SQL (backward compatible: new nullable or defaulted columns only).
- [ ] **Step 4: Run** `pnpm --filter @shareride/db test` and `pnpm --filter @shareride/api test:integration -- old-trips`; pass.
- [ ] **Step 5: Commit** `feat(pages): the tables for posts on PuffinRide's pages`.

### Task 5: publishing with the box, the switch, and `myTrip.pages`

**Files:**

- Modify: `packages/contracts/src/trips.ts`: publish body `z.object({ postOnPages: z.array(z.enum(pageNetworks)).max(2).optional() })`; `pagesTripRoute` (`PUT /v1/trips/{id}/pages`, body `{ post: boolean }`, 200 `myTripSchema`, 404, 409 `pages_not_changeable`); `myTripSchema.pages`: `{ state: "off" | "due" | "posted" | "taken_off" | "none", networks: PageNetwork[], at: string | null, facebookLink: string | null }`.
- Create: `apps/api/src/modules/pages/choice.ts` (`choosePages(tx, tripId, networks, now, dueInMinutes)`, `takeOff(tx, tripId, now)`, `pagesOf(rows, trip, now, enabled): MyTrip["pages"]`) and `store.ts` (row reads and writes, `wordsHashOf`).
- Modify: `apps/api/src/modules/trips/drafts.ts` (`publish(userId, tripId, postOnPages)`: keeps only networks enabled now, writes `trips.post_on_pages` and a `due` row each, due at `publishedAt + 15 min`, in the publish transaction); `routes.ts` (the body, the new route); `presentOne` adds `pages`.
- Test: `apps/api/src/modules/pages/choice.integration.test.ts`.

- [ ] **Step 1: Write the failing tests**: `publishing with both networks makes two due rows 15 minutes on`; `publishing from an older app (no field) makes none and state "off"`; `a network whose switch is off is dropped`; `turning it off before due cancels the rows, on again puts them back`; `turning it on for an unticked ride makes rows due a minute later`; `turning it off after posting sets taken off, and on again is refused with pages_not_changeable`; `on is refused under 2 hours from leaving`; `pages.state is "none" when both switches are off or the posts were given up or skipped`.
- [ ] **Step 2: Run** `pnpm --filter @shareride/api test:integration -- pages/choice`; fail.
- [ ] **Step 3: Implement**, the domain's `pagePostTimes` giving every number.
- [ ] **Step 4: Run** it and `pnpm --filter @shareride/api test:integration -- trips`; pass.
- [ ] **Step 5: Commit** `feat(pages): the driver chooses PuffinRide's pages when publishing`.

### Task 6: the story picture

**Files:**

- Modify: `apps/api/src/modules/search/ride-picture.ts`: `storySvg(ride, locale, { linkInBio: boolean })` adds "puffinride.is" under the day and time, and above it "Hlekkur í prófíl" (Icelandic) or "Link in bio" (English) when `linkInBio`; `drawPageStory(ride, locale): Promise<Buffer>` renders it and encodes the RGBA pixels with `jpeg-js` (`encode({ data, width, height }, 90)`); `PictureKind` gets `"pageStory"`.
- Modify: `apps/api/src/modules/search/routes.ts`: `tripPicturePaths.pageStory = "/v1/trips/:id/story.jpg"`, answered as `story.png` is, `Content-Type: image/jpeg`.
- Add `jpeg-js` `0.4.4` (exact) to `apps/api/package.json`.
- Test: `ride-picture.test.ts`, `link-preview.integration.test.ts`; `pnpm --filter @shareride/api story-pictures` writes the JPEG samples too.

- [ ] **Step 1: Write the failing tests**: `the page's story says Hlekkur í prófíl and puffinride.is, the driver's only puffinride.is`; `the words stay out of the top 270 and bottom 340 pixels` for the longest-names sample; `story.jpg answers a JPEG of 1080 × 1920` (first bytes `ff d8 ff`, size from the SOF0 marker) with CORP `cross-origin` and `no-cache`; `story.jpg is 404 where story.png is`.
- [ ] **Step 2: Run** `pnpm --filter @shareride/api test -- ride-picture` and the integration test; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both and `story-pictures`; look at the samples; pass.
- [ ] **Step 5: Commit** `feat(pages): the Instagram story as a JPEG that says Link in bio`, update spec 28's pictures (`docs/specs/images/share-a-ride/`), the privacy-gdpr line, CHANGELOG, and open PR 2 (the PR description justifies `jpeg-js`, ADR 0058).

## PR 3: posting (`feat(pages): post new rides on Facebook and Instagram`)

### Task 7: the Meta client

**Files:**

- Create: `apps/api/src/platform/page-publisher.ts` (the port), `page-publisher-meta.ts` (Graph API with `fetch`), `page-publisher-fake.ts`, `page-publisher-meta.test.ts` (against a fake `fetch`), `page-publisher-meta.contract.test.ts`.
- Modify: `apps/api/src/config.ts` (`META_PAGE_ID`, `META_PAGE_TOKEN`, `META_INSTAGRAM_ID`, each `unsetIfEmpty`; `config.pages: { pageId, token, instagramId } | null`, Instagram null without its ID), `config.test.ts`, `.env.example`.

**Interfaces:**

- Produces:
  - `interface PagePublisher { postToPage(message: string, link: string): Promise<{ id: string; link: string }>; changePagePost(id: string, message: string): Promise<void>; removePagePost(id: string): Promise<void>; findPagePost(link: string): Promise<{ id: string; link: string } | null>; postStory(imageUrl: string): Promise<{ id: string }>; storiesInLastDay(): Promise<number> }`.
  - `class PagePublishError extends Error { code: number | null; type: string; tokenInvalid: boolean; maybeDone: boolean }` (`tokenInvalid` for code 190; `maybeDone` for a timeout or 5xx after sending).
  - `graphVersion` constant; a story is `POST /{ig-id}/media` (`media_type=STORIES`, `image_url`), then wait for the container's `status_code` `FINISHED` (every 2 s, at most 60 s), then `POST /{ig-id}/media_publish`.

- [ ] **Step 1: Write the failing tests** against a fake `fetch`: each call's method, URL (with `graphVersion`) and form fields; the token sent as `access_token` in the body, never in a logged URL; error 190 gives `tokenInvalid`; a 500 after a post gives `maybeDone`; the error's message never holds Meta's `message` text. Config: production with `META_PAGE_TOKEN` and no `META_PAGE_ID` is a config error.
- [ ] **Step 2: Run** `pnpm --filter @shareride/api test -- page-publisher config`; fail.
- [ ] **Step 3: Implement.** The contract test (needs the three variables): an unpublished Page post (`published=false`) made, found and deleted; a story container made and left unpublished.
- [ ] **Step 4: Run** the unit tests; pass.
- [ ] **Step 5: Commit** `feat(pages): a client for Meta's Graph API`.

### Task 8: the job

**Files:**

- Create: `apps/api/src/modules/pages/job.ts` (`createPagePostingJob({ db, publisher, clock, logger, captureError, links, tokenFingerprint })` with `runOnce(): Promise<{ posted; changed; removed; skipped; failed }>`), `job.integration.test.ts`.
- Modify: `apps/api/src/server.ts`: `every(60_000, "page-posts", …)` when `config.pages` is not null.

Each run: stop if `page_posting_state.stoppedTokenFingerprint` equals this token's; else clear the stop. Claim rows that are `due` with `dueAt <= now` or `posted` Facebook rows, in batches of 20, each `for update skip locked`; load the ride as Find shows it (`shown(users)`, `notSuspended`, status `published`); call `pagePostStep`; do the step; write the row, `page_posting_state` and the trip's words hash. Before trying a Facebook post again after `maybeDone`, `findPagePost(link)` adopts what is there. Links: the trip page from `WEB_APP_URL`, the story from `API_ORIGIN`.

- [ ] **Step 1: Write the failing tests**, with the fake publisher: `posts a due ride on both networks and records Meta's IDs`; `two runs at once post once`; `adopts the post a lost answer made`; `changes the Facebook post when the departure moves`; `removes the Facebook post when the ride is cancelled, leaves, or is taken off`; `removes a post whose ride was cancelled as it went up`; `tries again after 1, 5, 30 and 120 minutes, then gives up and reports once`; `keeps trying a removal, and hands it over after 24 hours`; `stops on error 190 and reports once`; `resumes once the token changes`; `skips the story past 40 in 24 hours, still posts on Facebook`; `posts nothing with both switches off`.
- [ ] **Step 2: Run** `pnpm --filter @shareride/api test:integration -- pages/job`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it; pass.
- [ ] **Step 5: Commit** `feat(pages): post each new ride on Facebook and Instagram`.

### Task 9: telling the operator, and the console's lines

**Files:**

- Modify: `packages/domain/src/notifications/catalogue.ts`: kinds `pages_token_stopped` and `pages_remove_by_hand` (`{ push: false, email: "always", sms: false }`, operator notices, not switch-exempt); events `PagesTokenStopped`, `PagesHandOver` (`{ pagePostId }`) in `outboxEventTypes`.
- Modify: `apps/api/src/modules/notifications/{outbox,worker,texts}.ts`: both go to every active operator with the console role (as `switch_still_off`); `pages_remove_by_hand` reads its row: the network, the ride's route and day if the trip is still there, the Facebook post's address; never the driver.
- Create: `packages/contracts/src/admin-pages.ts` (`GET /v1/admin/pages`: configured networks, last post on each, the last problem and when, whether stopped); `apps/api/src/modules/pages/routes.ts`.
- Modify: `apps/admin/src/pages/settings/page.tsx`: under the group, "Last post", "Last story", "Last problem: none", and "Not set up: the token is missing." for a network not configured.
- Modify: `apps/api/src/modules/pages/job.ts`: record the events: a story under 24 hours old whose driver took it off or is deleting their account (`users.delete_after` set), once (`handed_over_at`); a removal failing 24 hours, once; the stop, once per token.

- [ ] **Step 1: Write the failing tests**: the worker sends each to every operator by email in English with no driver's name; `GET /v1/admin/pages` needs the console role and gives the state; the console shows the lines.
- [ ] **Step 2: Run** them; fail.
- [ ] **Step 3: Implement.** Subjects: "PuffinRide can't post on Facebook and Instagram" and "Remove a post by hand"; bodies as spec 38, 3.6, with the steps of `docs/operations/production.md` linked.
- [ ] **Step 4: Run** `pnpm check` and the integration tests touched; pass.
- [ ] **Step 5: Commit** `feat(pages): tell the operator when posting stops or a post must go by hand`.

### Task 10: PR 3's docs

- [ ] Write "Post new rides on Facebook and Instagram" in `docs/operations/production.md` (spec 38, 10, step by step, and "Replace the token"); `infra/render/production.yaml` gets the three keys with `sync: false` (and `render-blueprints.test.ts` passes); `docs/engineering/operator-console.md` the group; `docs/compliance/privacy-gdpr.md` the inventory row and Meta in the providers table as a separate controller; CHANGELOG. Run `npx --yes markdownlint-cli2@0.24.0` (0 issues) and `pnpm check`, commit `docs(pages): how to turn posting on`, open PR 3.

## PR 4: the screens (`feat(pages): the box on Check and publish and the part on Share this ride`)

### Task 11: the box on Check and publish

**Files:**

- Modify: `apps/mobile/src/app/drive/trips/[id]/review.tsx`: above Publish ride, a `Checkbox` (`pages.box`, `pages.boxFacebook` or `pages.boxInstagram` by `config.pageNetworks`), ticked when the step opens, `pages.boxHint` under it; left out when `pageNetworks` is empty; Publish sends `{ postOnPages: ticked ? pageNetworks : [] }`.
- Test: `apps/mobile/src/__tests__/pages.test.tsx` with `renderApp`.

- [ ] **Step 1: Write the failing tests**: `the box is ticked and names both networks`; `it names only Facebook when only Facebook is on`; `it is left out when neither is on`; `Publish sends the ticked networks`; `unticked, Publish sends none`.
- [ ] **Step 2: Run** `pnpm --filter @shareride/mobile test -- pages`; fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; pass.
- [ ] **Step 5: Commit** `feat(pages): the box on Check and publish`.

### Task 12: the part on Share this ride

**Files:**

- Create: `apps/mobile/src/sharing/pages-part.tsx`; modify `share-ride-panel.tsx` (before "Follow PuffinRide on Facebook").
- Test: `apps/mobile/src/__tests__/pages.test.tsx`; pictures in `apps/mobile/e2e/pictures.spec.ts` into `docs/specs/images/new-rides-on-our-pages/`.

- [ ] **Step 1: Write the failing tests**, one per state of spec 38, 3.2, item 4: off, due ("at about 14:20" in Atlantic/Reykjavik), posted (with "See it on Facebook" only when there is a Facebook post), taken off (no switch, the two sentences only for posts there were), none (no part); turning the switch calls `PUT /v1/trips/{id}/pages` and shows the answer.
- [ ] **Step 2: Run**; fail.
- [ ] **Step 3: Implement** with `Switch` and the design system's tokens.
- [ ] **Step 4: Run** `pnpm --filter @shareride/mobile test` and the web journeys (`pnpm --filter @shareride/mobile e2e:web`, on GitHub as Martin chose for long runs); pass.
- [ ] **Step 5: Commit**, add the pictures to spec 38, 5, CHANGELOG, open PR 4.

## PR 5: the legal texts (`docs(legal): Privacy Policy v6 and Terms v5 for posts on PuffinRide's pages`)

### Task 13: the new versions

- [ ] Add `privacy-v6.{en,is}.md` (v5 plus spec 38, 7's item in "Who can see what" and the line naming Meta Platforms Ireland in "Who we share it with") and `terms-v5.{en,is}.md` (13.2's licence), both `material: false`, in `packages/db/src/legal/published.ts` with their summaries and SHA-256; the lawyer's drafts in `docs/compliance/legal-texts/` say the same; `legal-places.test.ts` passes. No announcement while there are no real members (Martin, 2026-11-28). Merge before Martin turns a switch on; release with the next production release.

## After the build

- Martin's setup (spec 38, 10): Business account, bio link to
  `https://puffinride.is/rides`, the Meta app in Live, the token in Render;
  then the contract test with the token, and one test ride with both
  switches on.
- Move this plan's row in `docs/plans/README.md` to Built, and spec 38's
  status with it.

## As built: the calls made while building

The calls made where the plan or the spec left a choice, in the order they were made, each with what it costs if wrong. The final review (a fresh reviewer, 2026-11-29) found no Critical issue; its five Important findings were fixed in #333, each with a test that failed first.

- **Task 2:** the app's pages.* screen texts are added with the screens in PR 4 (Tasks 11-12), not here — keeps PR 1 to what it uses — cost if wrong: none.
- **Task 2:** RidePostInput.departsAt is Date | null (no when line), so spec 28's postText keeps working for a trip without times — cost if wrong: none.
- **Task 4:** anonymising a trip deletes its page_posts rows that owe nothing and keeps only a Facebook post still up (status posted), with trip_id null — the plan said only "set trip_id to null"; this leaves no orphan rows of removed posts or ended stories — cost if wrong: none, those rows mean nothing once the trip is anonymous.
- **Task 4:** trips.post_on_pages is not added to Download my data — a choice of networks, shown in Share this ride; the export lists the trip's route and times already — cost if wrong: a small export addition later.
- **Task 4:** migration named 0069_page_posts with drizzle-kit --name, meta files formatted with Prettier as earlier ones are.
- **Task 5:** a ride that went up keeps its Share this ride part (state posted or taken_off) while both console switches are off — spec 3.2 item 4 says the part is left out when both switches are off, but spec 7 says the driver can object at any time with one tap; the objection wins — cost if wrong: the part shows on posted rides after the operator turns posting off.
- **Task 5:** turning posting on again after turning it off before due makes the rows due at the later of their old due time and a minute from now — "puts it back" (3.2 item 5) keeps the 15-minute wait; a ride never ticked is due a minute later (item 4) — cost if wrong: a re-enabled ride waits up to 15 minutes.
- **Task 5:** a network given up or skipped stays so when posting is turned on; the switch's state is "off" only for networks never tried or cancelled — a ride is posted once a network (3.1) — cost if wrong: none.
- **Task 5:** wordsHashOf moves to Task 8, where the job first uses it; store.ts is choice.ts's pagePostsOf here — YAGNI within PR 2 — cost if wrong: none.
- **Task 5:** tooLateToPost(departsAt, now) added to the domain's limits.ts (tested) and used by pagePostStep and pagesOf, so the 2-hour rule is one function — cost if wrong: none.
- **Task 5:** setPages on a draft answers 404 (as the route's contract says), on a trip not published 409 pages_not_changeable.
- **Task 6:** the link block ("Hlekkur í prófíl", then "puffinride.is") goes under the stops, not between the day and the stops — still under the day and time (3.4), and the ride's words stay together — cost if wrong: a layout change.
- **Task 6:** when the words would reach into the mountains, storySvg drops a line of stops at a time, down to none, with layOutStory's new stopLines option — the tallest sample with Link in bio needs it — cost if wrong: an extreme ride's story names fewer stops.
- **Task 7:** Graph API pinned to v26.0, the newest in Meta's changelog when built — cost if wrong: one constant to bump.
- **Task 7:** the token goes in a POST's form and in the query of a GET or DELETE (they have no body); the client logs no URL and error reports drop URL queries (urlQueryParams false, scrubErrorBreadcrumb) — cost if wrong: switch to the Authorization header.
- **Task 7:** removing a post Meta says does not exist (code 100) counts as removed; the contract test checks Meta's answer — cost if wrong: a removal retried until handed over. (Changed in #333: only code 100 with subcode 33 means it does not exist.)
- **Task 7:** a lost Facebook post is adopted by reading the Page's 25 latest published_posts and matching the attachment's link — cost if wrong: a duplicate post when more than 25 posts went up since.
- **Task 7:** META_PAGE_TOKEN outside production (staging, local) is a config error, not only "not set up" — R38.5 "only production holds the tokens" — cost if wrong: a developer cannot try a test Page locally without changing APP_ENV.
- **Task 7:** the contract test makes the unpublished post and the story container with raw calls (the client never makes unpublished posts or leaves a container); the story part needs META_TEST_IMAGE_URL, a public JPEG — cost if wrong: none.
- **Task 8:** the job reads every waiting row with its ride first, and locks (for update skip locked) only the rows with something to do, one transaction each, held while Meta is called — cost if wrong: a slow story holds one connection up to ~90 s.
- **Task 8:** a Facebook post tried again after any failed try first looks for its post (findPagePost), as the row keeps no maybeDone flag — cost if wrong: one extra read per retry.
- **Task 8:** a Facebook row skipped or cancelled after a failed try first looks for a post a lost answer made, and adopts it so the next run removes it — cost if wrong: none. (Changed in #333: the search is its own pass at the start of each run, for rows cancelled, skipped or given up; see the Final lines.)
- **Task 8:** a story whose publish answer was lost (maybeDone) is given up, not tried again — an app cannot remove a second story — cost if wrong: a ride without its story.
- **Task 8:** while stopped by error 190, removals are still tried (3.5: "also while the token is broken"); a 190 on a post or change counts no try, so posts wait for the new token — cost if wrong: none.
- **Task 8:** a change refused with code 100 counts the post as removed (taken off by hand); a change failing after 4 tries keeps the post as it is, reported once — cost if wrong: a post with old words until it is removed. (Changed in #333: only code 100 with subcode 33.)
- **Task 8:** with META_PAGE_TOKEN, WEB_APP_URL and API_ORIGIN are needed too, and config.pages carries both (the post's link, the story's picture) — cost if wrong: none.
- **Task 8:** server.ts now gives the app pagesConfigured (Facebook with the token, Instagram with its account too), so /v1/config names the networks once the switches are on — cost if wrong: none.
- **Task 8:** the token fingerprint is the keyed hash (AUTH_SECRET) of the token, purpose meta-page-token — cost if wrong: none.
- **Task 8:** a removal failing 24 hours only sets handed_over_at here; the operator's email comes with Task 9's event in the same write.
- **Task 9:** the console route is GET /admin/v1/pages, the console's own prefix (as /admin/v1/me/emails), not /v1/admin/pages — cost if wrong: none.
- **Task 9:** both notices go in English whatever the operator's language (the console's language, spec 10; the brief says English); their texts exist in Icelandic too, as every key must — cost if wrong: an Icelandic operator reads English.
- **Task 9:** an email's link may be an outside https address (the Facebook post, Instagram, the runbook on GitHub); email-content keeps it as it is — cost if wrong: none.
- **Task 9:** "stopped" in the console is stoppedAt set; the job clears it within a minute of a new token — cost if wrong: the console says stopped for up to a minute after the token is replaced.
- **Task 9:** the new kinds need migration 0070_page_notices (the kind checks), generated by drizzle-kit.
- **Task 9:** the notices test was written before the code but run first after it — the worker would not compile without the handlers; the route and console tests were seen failing first.
- **Task 10:** the markdown lint's 14 issues are all in the git-ignored ledger and briefs; the committed docs have none — cost if wrong: none.
- **Task 11:** the box sits in the footer bar, right above Publish ride, so the driver sees it as they publish; Delete draft stays last in the screen (R31.3) — cost if wrong: a taller bar on small phones.
- **Task 11:** added a test for Instagram alone and one for Publish with both switches off (sends postOnPages: []), the spec's three wordings and "left out" — cost if wrong: none.
- **Task 11:** worked on a local branch pages-app while PR 3 (#332) waits for its checks, so PR 3 gets no PR 4 commits — cost if wrong: none.
- **Task 12:** "We remove the Facebook post…" and "The Instagram story ends…" show as the driver turns it off (spec 3.2, item 5: "Turning it off after posting says"), not every later visit, when they would be stale — cost if wrong: a driver opening the screen later reads only "Taken off PuffinRide's pages."
- **Task 12:** "since 14:20" is the time only, as the spec writes it, even for a post of an earlier day — cost if wrong: a post from yesterday reads as today's time.
- **Task 12:** a refused change (409 pages_not_changeable, only on a screen left open) says the generic error and keeps the switch; no new text — cost if wrong: a vague message in a rare case.
- **Task 12:** the part's state is the screen's until the trip is read again (keyed by pages.state and at) — cost if wrong: none.
- **Task 12:** the pictures route /v1/config and the trip's read in the picture script, as the test API holds no Meta token; checkTripToSelfoss split from postTripToSelfoss for the review picture — cost if wrong: none.
- **Task 12:** whole app suite run locally (147 suites, 2654 tests pass); the web journeys run in CI on the PR, as Martin chose GitHub for long runs.
- **Task 13:** Meta's paragraph sits after the Google/Apple and store paragraphs in "Who we share it with", not in the providers' list, which says each one processes data for us: Meta is a controller of its own (spec 7) — cost if wrong: none.
- **Task 13:** the Icelandic legal lines are mine (a non-native's), using the app's own name "Deildu þessari ferð"; a test holds the privacy item to that name — cost if wrong: a native reader polishes them in a later version.
- **Task 13:** an announcement text is kept in announcements.md, to send only if there are real members at release (Martin 2026-11-28: none while there are none) — cost if wrong: none.
- **Task 13:** the privacy item names "Share this ride" in the newest texts only; section 6 (outside the EEA) unchanged, as Meta transfers under its own controllership — cost if wrong: a lawyer may want a line there.
- **Final:** Declined-to-judge lines: a posted Facebook post stays when the ride fills up (R38.4 lists the removals; a ride is posted once) — the post would vanish and could not come back — cost if wrong: a full ride's post stays up until it leaves; findPagePost adopting Martin's own hand post with the same link: harmless, it is the ride's post either way; restore duplicates: runbook; contract-test token in shell history: process; post_on_pages out of Download my data stays as ruled (a choice, not collected data) — Martin may ask; Icelandic legal wording, basis and EEA section: for a native reader and the lawyer; Graph v26.0 and menu names: checked when Martin sets it up with the contract test; suspended driver turning it on: spec 3.1 as written; a working call not clearing the 190 stop: spec "until the token is replaced".
- **Final:** the lost-post search runs at the start of each run for Facebook rows cancelled, skipped or given up with tries > 0; found, the row becomes posted (words unknown, so the steps rewrite them) and one the driver had turned off sets pages_taken_off_at; not found, its tries go to 0; a failing search is tried again hourly; turning posting on again keeps the tries so the post is looked for first — cost if wrong: one extra GET a lost answer.
- **Final:** the anonymised removal row keeps meta_link, the post's address at Meta — spec 3.5 sends the operator "the post's address" after 24 hours; it holds no trip or person — cost if wrong: none.

Left for later (minor findings of the final review):

- story JPEG encoded on request on the main thread, cache keyed by part (CPU on a public route; story.png already costs the same).
- a process killed mid-call can post twice (Render's 30 s after SIGTERM, mainly a story's wait).
- a story whose publish answer was lost is given up without reading the container's status_code.
- findPagePost's exact link match is not checked against real Meta in the contract test.
- "since 14:20" has no day for a post of an earlier day (Ruling 59 stands for now).
- turning the switch off can wait on the job's row lock during a Meta call (up to about 90 s for a story).
- "Instagram: Not set up: the token is missing." also when only META_INSTAGRAM_ID is missing; a second token email possible in a deploy overlap.

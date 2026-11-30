# Spec 38: New rides on PuffinRide's Facebook Page and Instagram

**Owner:** Martin · **Date:** 2026-11-29 · **Status:** Approved
(Martin, 2026-11-29 14:21 UTC: "Ok approved"): Martin asked for it; what
Meta allows and the plan in 1.2 were put to him in the thread, he chose
how drivers say no (1.3) and how a story leads to its ride (3.4), and he
approved the rest as written.

Features: C1 (post a trip), C5 (manage my trips), H4 (operator settings)
([features](../product/features.md)). Builds on
[spec 28](2026-11-25-share-a-ride.md) (the post text, the story picture
and Share this ride) and the ride's link preview of
[spec 23, 3.10](2026-11-22-google-analytics-and-search.md#310-a-shared-rides-link-preview).
Decision: [ADR 0058](../decisions/0058-post-new-rides-through-metas-graph-api.md)
(a new outside service, Meta's Graph API; a new settings group; a JPEG
encoder).

## 1. Problem and goal

Martin, 2026-11-29: "Can we make every ride automatically shared on our fb
page and as Instagram story?"

PuffinRide's Facebook Page and Instagram account have only what Martin
posts by hand. Spec 28 lets a driver share their own ride, but most
drivers will not, and people who follow PuffinRide never see what is on
offer. If every new ride shows up on the Page and in PuffinRide's story by
itself, followers see real rides every day, the pages look alive, and each
post brings people to the ride's page.

**Goal:** within about 15 minutes of a ride being published, it is a post
on PuffinRide's Facebook Page and a story on PuffinRide's Instagram,
without anyone doing anything, and with nothing in either that names or
shows the driver.

### 1.1 What Meta allows (checked 2026-11-29 in Meta's developer docs)

- **A Page post.** An app can post on a Page with a Page access token and
  the `pages_manage_posts` permission (`POST /{page-id}/feed`, with the
  words and a link; Facebook then shows the link's preview card). It can
  change its own posts and delete them (`DELETE /{post-id}`).
- **An Instagram story.** An app can publish a story (`POST
  /{ig-id}/media` with `media_type=STORIES`, then `media_publish`), only
  for an Instagram **Business** account (not Creator) linked to the Page,
  with `instagram_basic`, `instagram_content_publish` and
  `pages_read_engagement`. The picture must be a **JPEG** (at most 8 MB,
  sRGB, 9:16 recommended) at a public address that Meta fetches.
- **No stickers on such a story**, so no link sticker: the picture has to
  say where to go. An app **cannot delete** an Instagram story or post; a
  story ends by itself after 24 hours.
- **Limits:** 50 published Instagram posts and stories in 24 hours (one
  page of Meta's docs says 100; we plan on 50), and 400 containers.
- **No App Review and no business verification.** Standard Access, which
  every app has, covers people with a role on the app. Martin is the
  app's admin and the admin of the Page and the Instagram account, so the
  app may post to them. Advanced Access (posting for other people's
  pages) is what needs App Review and a verified business; we never need
  it. So the company (ehf.,
  [ADR 0053](../decisions/0053-a-private-limited-company-not-a-nonprofit.md))
  is not needed for this.
- A token that does not run out: a Page access token taken with a
  long-lived user token has no end date (Meta's access token docs). It stops working if Martin
  changes his Facebook password, removes the app or loses his role on the
  Page.

### 1.2 What was put to Martin

1. Our own API posts each ride, about 15 minutes after it is published,
   so a quick fix or a cancel never gets posted.
2. The words are spec 28's post text (route, day, time, stops, link),
   never the driver's name, photo, car or price; Icelandic and English in
   one Facebook post; the story in Icelandic.
3. The Facebook post is removed when the ride is cancelled or has left.
4. A console switch, off until Martin's token is in Render.
5. Martin sets up: Instagram as a Business account linked to the Page, a
   Meta developer app switched to Live, and a long-lived token in Render.

### 1.3 Martin's choice: drivers can say no

Asked on a card, "Should drivers be able to keep their ride off our
Facebook and Instagram?", Martin chose **"Posted unless the driver
unticks"** (2026-11-29 13:46 UTC): Publish gets a ticked box, and a
driver can untick it for that ride. The other options were a box that
starts unticked, and every ride with no choice. A route and a time from a
small place can point to one person, so drivers get a one-tap way to say
no (section 7).

### 1.4 Approaches

1. **Our API posts through Meta's Graph API (chosen).** A few HTTPS calls
   from a job in the API, no SDK. Free; we control the words (R28.2), when
   a post goes and when it is removed; one token in Render. We write and
   keep the code, and Meta may change its API (it versions it, each
   version lasting about two years).
2. **A posting service (Buffer, Make, Zapier) reading a feed of new
   rides.** Less code, but a monthly fee, one more company that gets every
   ride, little control over removing a post when a ride is cancelled,
   and the same Meta limits underneath. Dropped.
3. **A "Post it" button per ride in the console.** Safe and simple, but
   not automatic, which is what Martin asked for. Dropped.

## 2. User stories

- As someone who follows PuffinRide on Facebook, I see new rides in my
  feed, tap one and land on its page to book.
- As someone who follows PuffinRide on Instagram, I see today's new rides
  in PuffinRide's story, with the address to find them.
- As a driver, I see before I publish that my ride will go on PuffinRide's
  pages, what they will show, and I can untick it.
- As a driver who changes my mind, I turn it off from the ride's Share
  this ride screen, and the Facebook post goes.
- As the operator, I turn posting on and off in the console, and I learn
  when it stops working.

## 3. Behaviour

### 3.1 Which rides are posted

A ride is posted on a network (Facebook or Instagram) when, at the time
the post is due:

1. its driver chose that network: the box left ticked when publishing
   named it, or the driver turned posting on later (3.2), and has not
   turned it off since;
2. the console's switch for that network is on (3.6), now as when the
   driver chose it;
3. Find shows the ride: it is published, has not left its first stop, and
   its driver is not suspended or deleting their account;
4. its first departure is at least 2 hours away (a ride leaving sooner has
   no time to fill from a post).

The post is due **15 minutes after publishing**, or a minute after a
driver turns posting on later. A ride is posted once on each network;
editing it does not post it again. A ride published while a switch is off
is not posted on that network when the switch is turned on later. A whole trip is posted, from its first stop to its last, as Share
this ride shares it (spec 28, 3.2).

### 3.2 The driver's box, and turning it on or off later

1. **On Check and publish** (spec 3, 3.8; spec 31, 3.11), above the
   Publish ride button: a ticked checkbox, **"Also post it on PuffinRide's
   Facebook and Instagram"**, and under it: "Only the route, the day and
   the time, with a link. Never your name, photo, car or price." It is
   ticked each time the step opens; unticking it applies to this ride
   only.
2. It names only the networks whose switch is on ("…on PuffinRide's
   Facebook", "…on PuffinRide's Instagram"), and it is left out when both
   are off: nothing is promised that will not happen.
3. With Publish the app sends the networks the box named, when it was
   left ticked. A ride is posted only on those (R38.1): a switch turned on
   within the 15 minutes does not add its network. An app built before
   this spec sends nothing, and its rides are not posted, as their
   drivers never saw the box.
4. **On Share this ride** (spec 28, 3.2), on the published screen and the
   screen of its own, a new part before "Follow PuffinRide on Facebook":
   **"On PuffinRide's pages"**, a switch, and one line saying where the
   ride is, naming only the networks it applies to (Atlantic/Reykjavik
   times):
   - **off, never posted** (the box unticked, or published from an older
     app): "Not on PuffinRide's pages. Turn it on to post it on
     PuffinRide's Facebook and Instagram." Turning it on is the driver's
     choice, as the ticked box is: it is due a minute later, on the
     networks named, while 3.1 items 3 and 4 hold;
   - **due**: "It goes on PuffinRide's Facebook and Instagram at about
     14:20.";
   - **posted**: "On PuffinRide's Facebook and Instagram since 14:20.",
     with **See it on Facebook**, a link to the post (to share it on from
     there), when there is a Facebook post;
   - **taken off** (the driver turned it off after posting): "Taken off
     PuffinRide's pages." with no switch: a ride is posted once;
   - the part is left out when both console switches are off, when the
     ride is less than 2 hours from leaving and not posted, and when its
     posts were given up or skipped on every network it names.
5. Turning the switch off before the post is due cancels it; turning it
   on again puts it back. Turning it off after posting says: "We remove
   the Facebook post within a few minutes. The Instagram story ends by
   itself within 24 hours." (each sentence only when there is such a
   post), and the operator gets an email to remove the story by hand
   (3.5).

### 3.3 The Facebook post

`POST /{page-id}/feed` with the words below as `message` and the ride's
page as `link`, so Facebook shows the ride's own preview card (spec 23,
3.10), each reader's in their language. The words, Icelandic first:

```text
Far í boði: Reykjavík → Akureyri
Föstudagur 4. desember kl. 09:00
Mótsstaðir á leiðinni: Borgarnes, Blönduós

Ride on offer: Reykjavík → Akureyri
Friday 4 December at 09:00
Stops on the way: Borgarnes, Blönduós

Bókaðu sæti · Book a seat 👇
```

- The lines are spec 28's post text (3.4), with the first line written
  for PuffinRide rather than the driver ("Far í boði" / "Ride on offer"
  in place of "Býð far" / "Offering a ride"), the stops line only when
  there are stops, and "Óskaðu eftir sæti · Ask for a seat" for a ride
  where the driver approves each booking.
- The link is the post's link, not in the words: Facebook makes the card
  of it. The link has no language (spec 28, 3.4).
- No hashtags, and never a name, the car, a price, a fee, payment or a
  seat count (R28.2).

### 3.4 The Instagram story

- The picture is spec 28's story picture (3.5) in Icelandic, as a JPEG
  (quality 90): the route, the day and time, the stops and the scene, with
  "Laus sæti" while the ride can be booked.
- **Link in bio**, since a story made by an app cannot have a link
  sticker and words on a story cannot be tapped: the automatic story's
  picture says "Hlekkur í prófíl" (Link in bio) and "puffinride.is" under
  the day and time, in the words' area (out of the top 270 and bottom 340
  pixels). PuffinRide's Instagram bio links to All rides
  (`https://puffinride.is/rides`, spec 4, 3.8), so a viewer taps the
  account's name, then the link (10). The driver's own story picture
  (spec 28, 3.5) gets only "puffinride.is", as it takes a sticker.
  Martin, asked how a story links to its ride, said "Should be
  streamlined" (2026-11-29 14:10 UTC), read as the fully automatic way;
  the other ways put to him were posting each story himself with a
  sticker, and the link sent back in a message to whoever replies (which
  needs Meta's App Review and a verified business).
- Its address is `/v1/trips/{id}/story.jpg?lang=is`, answering as
  `story.png` does (spec 28, 3.5), so Meta can fetch it from
  `API_ORIGIN`.
- At most **40 stories in 24 hours** (below Instagram's 50, leaving room
  for Martin's own). Past that, the ride gets only the Facebook post, and
  its Instagram post is skipped.

### 3.5 Changes, cancellations and departures

- **A change** to the day, the time or the stops (spec 6, 3.2) changes the
  Facebook post's words to match (`POST /{post-id}` with the new
  `message`; an app can change its own posts). The story cannot be
  changed; it ends within 24 hours.
- **The Facebook post is removed** when the ride is cancelled, when it
  leaves its first stop, when its driver turns posting off (3.2, item 5),
  is suspended or starts deleting their account. Turning the console's
  Facebook switch off leaves the posts that are up as they are (3.6).
- **A removal keeps being tried** until Meta takes it: after 1, 5, 30 and
  120 minutes, then once an hour, also while the token is broken (3.6),
  and after the trip's own data are gone: a removal that is still owed
  keeps only the network and Meta's post ID, never the trip or the
  driver. After 24 hours of failing, the operator gets an email to remove
  the post by hand, with its address.
- **The Instagram story** cannot be removed by the app. A story of a
  cancelled ride ends by itself within 24 hours. Only when a driver turns
  posting off, or starts deleting their account, while their story is up
  (under 24 hours old) does the operator get an email to remove it by
  hand in Instagram.

### 3.6 The operator

1. **Console, Settings, a new group "Facebook and Instagram"** with two
   switches, both off by default: **Post new rides on Facebook** and
   **Post new rides on Instagram** (ADR 0058 lists them, R10.4). A switch
   that is on without its token in the environment says "Not set up: the
   token is missing." and nothing is posted.
2. Turning the Facebook switch off stops new posts and leaves posts that
   are up as they are; they still go when their ride is cancelled or
   leaves, as long as the token works.
3. Under the switches: when the last post went out on each network, and
   the last problem, if there was one.
4. **When Meta refuses**, a post is tried again after 1, 5, 30 and 120
   minutes, then given up for that ride and network and reported to
   Sentry once. When Meta says the token no longer works (error 190), all
   posting stops until the token is replaced, it is reported to Sentry,
   and the operator gets one email: "PuffinRide can't post on Facebook
   and Instagram: the token stopped working." with the steps to make a
   new one (10).
5. **Emails to the operator:** the token one (item 4), "remove this story
   by hand" and "remove this Facebook post by hand" (3.5), with the
   post's day, route and address, never the driver's name. They need
   action, so they go to every operator with the console role, always,
   not through spec 25's "Emails to you" ticks, which start off. They are
   rare: one per token stop, one per story or post a driver takes off.
6. **Only production posts.** Staging and development never get the
   tokens, so their switches say "Not set up".

### 3.7 What is not built

- No Facebook Page stories, Reels, Instagram feed posts or carousels.
- No daily digest ("Today's rides") in place of one post a ride: one post
  a ride is what Martin asked for. A digest can replace it if the Page
  gets too busy (Revisit in ADR 0058).
- No posting of rides into Facebook groups: no app can (spec 28, 1.1).
- No Meta SDK, pixel or script anywhere (R28.3 stands).

## 4. Rules

- **R38.1** A ride is posted only on the networks its driver chose: the
  box they saw and left ticked when publishing, or posting they turned on
  later on Share this ride, and only until they turn it off.
- **R38.2** What PuffinRide posts holds what spec 28's post text and story
  picture hold (R28.2): the route, its meeting points, the day, the time
  and the link (or the address), never a name, a photo, the car, a price,
  a fee, a payment or a seat count.
- **R38.3** A ride is posted only while Find shows it, at least 2 hours
  before it leaves, once a network, 15 minutes after it is published.
- **R38.4** Its Facebook post is removed when the ride is cancelled or
  leaves, or when its driver turns posting off, is suspended or deletes
  their account.
- **R38.5** Posting is off until the operator turns it on, and only
  production holds the tokens.

## 5. Screens

Check and publish, above the button:

```text
┌──────────────────────────────────────────┐
│ [✓] Also post it on PuffinRide's         │
│     Facebook and Instagram               │
│     Only the route, the day and the      │
│     time, with a link. Never your name,  │
│     photo, car or price.                 │
└──────────────────────────────────────────┘
[ Publish ride ]
```

Share this ride, before "Follow PuffinRide on Facebook":

```text
On PuffinRide's pages                  [on ●]
It goes on PuffinRide's Facebook and Instagram at about 14:20.

(after posting)
On PuffinRide's pages                  [on ●]
On PuffinRide's Facebook and Instagram since 14:20.  See it on Facebook

(turned off after posting)
On PuffinRide's pages
Taken off PuffinRide's pages.
We remove the Facebook post within a few minutes. The Instagram story
ends by itself within 24 hours.

(unticked when publishing)
On PuffinRide's pages                  [○ off]
Not on PuffinRide's pages. Turn it on to post it on PuffinRide's
Facebook and Instagram.
```

As built (2026-11-29; the test API's switches and the ride's state
answered by the picture script, `apps/mobile/e2e/pictures.spec.ts`):

- Check and publish:
  [phone](images/new-rides-on-our-pages/check-and-publish-phone-light.png),
  [laptop](images/new-rides-on-our-pages/check-and-publish-laptop-light.png).
- Share this ride, due:
  [phone](images/new-rides-on-our-pages/share-this-ride-phone-light.png),
  [laptop](images/new-rides-on-our-pages/share-this-ride-laptop-light.png).
- The part in each state:
  [off](images/new-rides-on-our-pages/part-off-phone.png),
  [due](images/new-rides-on-our-pages/part-due-phone.png),
  [posted](images/new-rides-on-our-pages/part-posted-phone.png),
  [taken off](images/new-rides-on-our-pages/part-taken-off-phone.png).

Console, Settings:

```text
Facebook and Instagram
Post new rides on Facebook        [on ●]   Last post 14:20
Post new rides on Instagram       [on ●]   Last story 14:21
                                           Last problem: none
```

## 6. Data and API

- `trips.post_on_pages`, the networks the driver chose (an empty list by
  default): set by Publish, changed by the switch (3.2).
- `page_posts`, one row a ride and network: `trip_id`, `network`
  (`facebook`, `instagram`), `status` (`due`, `posted`, `removed`,
  `skipped`, `given_up`), `due_at`, `meta_id` (the post's or the story's
  ID at Meta), `posted_at`, `removed_at`, `attempts`, `next_try_at`,
  `last_error` (Meta's error code and type, never a message holding a
  person's data). It goes with its trip.
- `POST /v1/trips/{id}/publish` takes `{ "postOnPages": ["facebook",
  "instagram"] }` (optional, none when left out; a network whose switch is
  off is dropped). `PUT /v1/trips/{id}/pages` with `{ "post": boolean }` is
  the switch; turned on, it takes the networks whose switches are on, and
  it refuses (409) for a ride taken off, posted, or under 2 hours from
  leaving. `myTrip` gets `pages`: its state (3.2, item 4), the networks,
  the due or posted time and the Facebook post's address.
- A removal owed after the trip's data are erased or made anonymous (3.5)
  is a row of its own with only the network, Meta's ID and its tries; the
  erasure and the trips' retention leave it.
- `GET /v1/trips/{id}/story.jpg` beside `story.png` (3.4), not in the
  OpenAPI document.
- A job in the API, every minute (as the others in `server.ts`): posts
  what is due, removes what has to go, changes what changed. A Graph API
  client of a few `fetch` calls in `apps/api/src/platform/`, with the
  version pinned (`v24.0` or the newest when built).
- The rules of 3.1 and 3.5 (what to post, change or remove) live in the
  domain, free of I/O; the post's words come from one builder shared by
  the API and the app (spec 28's `postText`, moved where both can use it).
- Environment: `META_PAGE_ID`, `META_PAGE_TOKEN` (a secret, in Render
  only), `META_INSTAGRAM_ID`.
- `pnpm --filter @shareride/api test:contract` gets a Meta check: an
  unpublished Page post made and deleted, and a story container made but
  not published.

## 7. Privacy and safety

- **What is posted is public already**: the ride's page shows it to
  anyone with the link (spec 4, 3.7), and the link preview the same
  (R23.8). Posting it on PuffinRide's pages shows it to more people and
  leaves a copy with Meta, so R38.2 keeps the driver's name, photo, car
  and prices out, as R28.2 does.
- **A route and a time can still point to one person** (a ride from a
  small settlement on a given morning), so it is personal data. Basis:
  PuffinRide's legitimate interest in making rides known to passengers,
  which is also the driver's interest; the driver can object at any time
  with one tap (3.2), and the Facebook post then goes (R38.4).
- **Meta** gets the post's words, the link and the story picture, from our
  server, and shows them under its own terms and privacy policy. Meta is
  not our processor: on our Page and account it decides how it uses what
  is posted. For what Meta collects about people who look at our Page,
  Meta and PuffinRide are joint controllers under Meta's Page Insights
  Controller Addendum, which applies by itself to every Page.
- **Privacy Policy v6** (a new version, Martin's word needed; not
  material, so nobody accepts again; announced only once real members
  exist, as Martin said for v5), a new item in "Who can see what":
  "**PuffinRide's Facebook Page and Instagram:** unless you untick it when
  you publish, we post your trip's route, meeting points, day and time,
  with a link to it, on PuffinRide's Facebook Page and as a story on
  PuffinRide's Instagram, never your name, photo, car or prices. Meta
  shows them to anyone, under its own privacy policy. You can turn it off
  for a trip at any time in Share this ride; we then remove the Facebook
  post, and the Instagram story ends within 24 hours. Basis: our
  legitimate interest in making trips known to passengers." And a line in
  "Who we share it with" naming Meta Platforms Ireland for this.
- **Terms v5**: section 13.2's licence gets "and to show your trips'
  route, meeting points, day and time on PuffinRide's own Facebook Page
  and Instagram, unless you turn that off". Not material.
- [privacy-gdpr.md](../compliance/privacy-gdpr.md) gets the line and the
  inventory row; the store privacy answers (`marketing/stores/`) do not
  change, as nothing more is collected from the phone.
- No new analytics events. Logs name the trip's ID and Meta's IDs, never
  the post's words.

## 8. Texts

| Key | English | Icelandic |
| --- | ------- | --------- |
| `pages.box` | Also post it on PuffinRide's Facebook and Instagram | Birta hana líka á Facebook og Instagram PuffinRide |
| `pages.boxFacebook` | Also post it on PuffinRide's Facebook | Birta hana líka á Facebook PuffinRide |
| `pages.boxInstagram` | Also post it on PuffinRide's Instagram | Birta hana líka á Instagram PuffinRide |
| `pages.boxHint` | Only the route, the day and the time, with a link. Never your name, photo, car or price. | Aðeins leiðin, dagurinn og tíminn, með hlekk. Aldrei nafnið þitt, mynd, bíll eða verð. |
| `pages.heading` | On PuffinRide's pages | Á síðum PuffinRide |
| `pages.networks.*` | Facebook and Instagram · Facebook · Instagram | Facebook og Instagram · Facebook · Instagram |
| `pages.off` | Not on PuffinRide's pages. Turn it on to post it on PuffinRide's {networks}. | Ekki á síðum PuffinRide. Kveiktu á þessu til að birta hana á {networks} PuffinRide. |
| `pages.due` | It goes on PuffinRide's {networks} at about {time}. | Hún fer á {networks} PuffinRide um kl. {time}. |
| `pages.posted` | On PuffinRide's {networks} since {time}. | Á {networks} PuffinRide frá kl. {time}. |
| `pages.see` | See it on Facebook | Sjá hana á Facebook |
| `pages.takenOff` | Taken off PuffinRide's pages. | Tekin af síðum PuffinRide. |
| `pages.removingPost` | We remove the Facebook post within a few minutes. | Við fjarlægjum færsluna á Facebook innan fárra mínútna. |
| `pages.storyEnds` | The Instagram story ends by itself within 24 hours. | Story á Instagram hverfur sjálf innan sólarhrings. |
| `pages.post.offer` | Ride on offer: {route} | Far í boði: {route} |
| `pages.post.book` | Bókaðu sæti · Book a seat 👇 | (the same: one line in both languages) |
| `pages.post.ask` | Óskaðu eftir sæti · Ask for a seat 👇 | (the same) |
| `console.pages.*` | the group, its switches, "Last post", "Last problem", "Not set up: the token is missing." | (the console is in English, spec 10) |

The emails to the operator are in English, as spec 25's are. The
Icelandic texts want a native read.

## 9. Testing

- Domain: which rides are due, skipped, changed and removed (3.1, 3.5),
  per network as the driver chose, turned on later, the 40-a-day cap, the
  tries and waits, the token stop, a removal owed after the trip is
  erased; the post's words
  in both languages, with and without stops, instant and approval, never
  a name, car, price or seat count (R38.2).
- API, against the database: Publish with and without the box, from an
  old app (no field), the switch before and after posting, cancel, leave,
  suspend, delete account, the console switches, `story.jpg` (a JPEG,
  1080 × 1920), with a fake Meta client that records its calls and can
  refuse.
- App: the box on Check and publish (ticked, its three wordings, left out
  when both switches are off), the part on Share this ride in each state.
- Contract test against Meta, by hand with the token (6).

## 10. What Martin sets up

About 20 minutes, once, on a computer; the steps go in
`docs/operations/production.md` with the build:

1. **Instagram:** in the Instagram app, Settings, Account type and tools,
   switch to a professional account and pick **Business** (not Creator),
   category Transportation service; then link it to the PuffinRide
   Facebook Page (Meta Business Suite, Settings, Linked accounts). In Edit
   profile, set the bio's link to `https://puffinride.is/rides` (3.4).
2. **Meta developer app:** at developers.facebook.com, with his own
   Facebook login, create an app of type Business named PuffinRide, with
   the Pages and Instagram use cases; privacy policy
   `https://puffinride.is/privacy`, data deletion
   `https://puffinride.is/delete-account`, icon the puffin pin; switch it
   to **Live**. If it asks for a business portfolio, one in Martin's own
   name will do; no verification.
3. **The token:** in the Graph API Explorer, give the app the permissions
   of 1.1, take a long-lived user token, and from it the Page's token
   (no end date). Paste it into Render, production's environment, as
   `META_PAGE_TOKEN`, with `META_PAGE_ID` and `META_INSTAGRAM_ID`. Never
   in the chat or the repository.
4. Turn the two switches on in the console, and publish a test ride.

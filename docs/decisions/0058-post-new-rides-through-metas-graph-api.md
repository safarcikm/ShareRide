# 0058. Post new rides on our own Facebook Page and Instagram through Meta's Graph API

- **Status:** Accepted (Martin, 2026-11-29)
- **Date:** 2026-11-29
- **Deciders:** Martin
- **Related:** [spec 38](../specs/2026-11-29-new-rides-on-our-facebook-and-instagram.md);
  [spec 28](../specs/2026-11-25-share-a-ride.md) (R28.2, R28.3);
  [ADR 0049](0049-draw-link-preview-pictures-with-resvg.md) (the story
  picture); [ADR 0032](0032-operator-settings-list-ranges-and-versions.md)
  (adding a setting needs an ADR, R10.4)

## Context

Martin wants every new ride to appear on PuffinRide's Facebook Page and
as a story on PuffinRide's Instagram by itself (spec 38). Today the Page
and the account hold only what he posts by hand.

Meta's Graph API lets an app post on a Page and publish a story for an
Instagram Business account linked to that Page. With Standard Access,
which every app has, this works for people with a role on the app, so
posting to our own Page and account needs no App Review and no business
verification, and so no company yet (ADR 0053). Story pictures must be
JPEG at a public address; stories made by an app cannot have a link
sticker and cannot be deleted by the app; Instagram allows 50 a day.

Our story picture is drawn with resvg (ADR 0049), which makes PNG only,
and the API has no JPEG encoder: profile photos arrive as JPEG from the
phone and are only checked.

Spec 28 kept Meta's code out of the apps and the website (R28.3); that
stays.

## Options considered

1. **Our API calls the Graph API with `fetch`.** A few HTTPS calls, a
   Page token in the environment, no SDK. Free, and we decide the words,
   the timing and when a post goes. We keep up with Meta's API versions
   (each lasts about two years).
2. **A posting service (Buffer, Make, Zapier) fed by a list of new
   rides.** Little code, but a monthly fee, one more company that gets
   every ride, and little control over removing a post when a ride is
   cancelled.
3. **A "Post it" button per ride in the console.** No outside service
   beyond Meta, but not automatic, which is what was asked for.

For the JPEG: **`jpeg-js`** (0.4.4, BSD-3-Clause, pure JavaScript, no
dependencies), fed the pixels resvg already makes; or **`sharp`**
(libvips, a native package of tens of megabytes, faster, and much more
than we need). One JPEG a ride in a background job does not need speed.

## Decision

We will post new rides on PuffinRide's own Facebook Page and Instagram
from a job in the API that calls Meta's Graph API directly with `fetch`,
with the API version pinned, a never-ending Page token in production's
environment only (`META_PAGE_TOKEN`, with `META_PAGE_ID` and
`META_INSTAGRAM_ID`), and no Meta SDK anywhere. We encode the story
picture as JPEG with `jpeg-js`. We add a settings group, "Facebook and
Instagram", with two switches, `post_rides_facebook` and
`post_rides_instagram`, each 0 or 1, off by default. Only our own Page
and account are ever posted to; we never ask for Advanced Access.

## Consequences

- Followers see every new ride without anyone doing anything, and each
  post brings people to the ride's page.
- Meta becomes a recipient of each ride's route, meeting points, day and
  time (never a name, photo, car or price, R38.2): the privacy notice and
  the terms get new versions (spec 38, 7), and drivers can say no per
  ride (R38.1).
- One more secret to keep; it stops working if Martin changes his
  Facebook password or loses his role on the Page, and posting then stops
  with an email to the operator (spec 38, 3.6).
- A new runtime dependency, `jpeg-js`, and a new external service whose
  API changes on Meta's schedule: the pinned version needs moving up about
  every two years.
- A story cannot be taken back early: a driver who says no after posting
  waits up to 24 hours for it to end, unless the operator removes it by
  hand.
- Follow-up: Martin's setup (spec 38, 10), the contract check, and the
  runbook steps for a new token.

## Revisit when

- More than about 20 rides a day are published: one post a ride may then
  crowd the Page, and a daily digest may work better.
- Meta changes Standard Access, the content publishing API or its
  limits, or starts requiring review for posting to an app owner's own
  Page.
- PuffinRide wants to post to pages it does not own, or Meta's reach for
  automated posts turns out poor.
- A posting service is needed anyway for other channels (TikTok, X).

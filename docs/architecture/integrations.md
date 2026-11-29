# External integrations

**Owner:** Martin · **Last reviewed:** 2026-11-15 · **Status:** Proposed

Every external service sits behind a port (interface) in the backend, so a
provider can be replaced by writing one adapter. Providers that process
personal data must offer an EEA region or adequate safeguards and sign a data
processing agreement ([ADR 0007](../decisions/0007-eea-hosting-and-data-residency.md)).

Provider names are candidates to evaluate, not commitments, unless the row
links an ADR that chose one.

| Need | Port | Candidates | Phase | Notes |
| ---- | ---- | ---------- | ----- | ----- |
| Map display | None (drawn in the app) | **Our own map of Iceland** from Natural Earth data ([ADR 0024](../decisions/0024-own-simple-map-of-iceland.md)); no provider | 2 | If zoomable maps are needed: MapTiler ([ADR 0021](../decisions/0021-map-tiles-from-maptiler.md)) or our own tiles ([ADR 0009](../decisions/0009-maps-and-routing.md)) |
| Routing (distances between meeting points) | `Router` | **Our own road file** from the OpenStreetMap extract of Iceland ([ADR 0031](../decisions/0031-distances-from-our-own-road-file.md)); no provider | 2 | Legs computed when a point is activated or moved, not on every request ([road file](../engineering/road-file.md)). If driving times need traffic or turn costs: OSRM self-hosted ([ADR 0009](../decisions/0009-maps-and-routing.md)) |
| Place search (geocoding) | `Geocoder` | Our own meeting-point and place-name index; national geodata as a source | 2 | Iceland place names from the national geodata portal; addresses from the official address register |
| SMS (the code that checks a phone number, critical alerts) | `SmsSender` | **Vonage**, EU endpoint ([ADR 0023](../decisions/0023-sms-with-vonage.md)); 46elks as the fallback | 2 | Watch cost and fraud (SMS pumping); rate-limit |
| Email | `EmailSender` | **Mailjet's Send API**, data in the EU ([ADR 0027](../decisions/0027-email-through-mailjet.md)) | 2 | Transactional only, in the person's language, with open and click tracking off in every message. `EMAIL_PROVIDER`: `mailjet`, `dev` (printed in the API terminal, refused in production) or `none` (staging until there is a domain). A send gives up after 30 seconds; one whose answer is lost is never sent again |
| Push notifications | `PushSender` | **Expo's push service**, which hands each push to Apple (APNs) or Google (FCM) ([ADR 0026](../decisions/0026-push-through-expo.md)) | 2 | One token per signed-in session, gone when the session ends; tokens Expo reports dead are removed; a send gives up after 30 seconds. `EXPO_ACCESS_TOKEN` when set |
| Error tracking and uptime | n/a | **Sentry, EU data region** ([ADR 0020](../decisions/0020-error-tracking-with-sentry-eu.md)) | 2 | Scrub personal data before sending |
| Object storage (photos) | `FileStorage` | **Hetzner Object Storage, Nuremberg** ([ADR 0022](../decisions/0022-photo-storage-on-hetzner.md), [ADR 0037](../decisions/0037-photo-storage-in-nuremberg.md)) | 2 | Private bucket, signed links, metadata removed before storing |
| Sign in with Google and Apple | `IdentityProvider` | **Google and Apple**, through our API's browser flow ([ADR 0034](../decisions/0034-google-and-apple-sign-in-through-our-api.md)) | 2 | Authorization code with a nonce, and PKCE for Google; ID tokens checked in the API with `jose`. We keep the subject ID and a verified email. `GOOGLE_SIGN_IN` and `APPLE_SIGN_IN`: the provider, `dev` (a stand-in page of made-up people, refused in production) or `off` (the default on a server). Apple's client secret is a JWT the API signs with the team's key (ES256), remade before each hour ends |
| Posting new rides on our own Facebook Page and Instagram | `PagePublisher` | **Meta's Graph API**, called with `fetch`, no SDK ([ADR 0058](../decisions/0058-post-new-rides-through-metas-graph-api.md), proposed) | 2 | Our own Page and Instagram Business account only (Standard Access, no App Review); a Page token in production's environment only; stories as JPEG with `jpeg-js` ([spec 38](../specs/2026-11-29-new-rides-on-our-facebook-and-instagram.md)) |
| Analytics | `Analytics` | PostHog (EU cloud) or self-hosted alternative | After the beta, if needed | None in the beta (spec 12); consent-based; no session recording of personal screens |
| Weather warnings | `WeatherWarnings` | Veðurstofa Íslands (Icelandic Met Office) data services | 4 | Match warning areas to trip routes |
| Road conditions and closures | `RoadConditions` | Vegagerðin web services (DATEX II) | 4 | Match closed road sections to legs |
| Electronic ID | `IdentityVerifier` | Auðkenni directly (OIDC) or through a broker such as Signicat | 4 | Optional verification badge for residents |
| Document ID check (visitors) | `IdentityVerifier` | A document-verification provider with EU processing | 5 | Only if the beta shows a need |
| Payments | `PaymentProvider` | Rapyd, Teya, Straumur (Icelandic acquirers); a non-Icelandic entity would open Stripe or Adyen | 2 | In the app from the beta, see [ADR 0013](../decisions/0013-in-app-payments-only.md); provider chosen in its own ADR. Until then a test provider (`PAYMENT_PROVIDER=test`, local and staging only, refused in production) opens the app's own test screen and moves no money |
| Flight status (KEF) | `FlightStatus` | Isavia data or a flight data API | 5 | For airport trips |

## Integration rules

1. **Timeouts and retries** on every outbound call; failures never block a
   booking transaction. Side effects (SMS, email, push) run from the outbox in
   the worker.
2. **Idempotency keys** for anything that sends a message or moves money.
3. **No personal data in URLs or logs** sent to third parties.
4. **Contract tests** for each adapter against the provider's sandbox; unit
   tests use an in-memory fake of the port.
5. **Kill switch:** each integration can be disabled by a feature flag without
   a deploy.
6. **Record the decision:** adding a provider means an ADR or an update to an
   existing one, and an entry in the record of processing activities.

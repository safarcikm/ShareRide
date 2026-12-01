# Specs

One design spec per feature, written during brainstorming and approved by the
owner before planning starts. See the [workflow](../engineering/workflow.md#specs).

File name: `YYYY-MM-DD-<topic>.md`, for example `2026-12-01-post-a-trip.md`.

## Sections

1. **Problem and goal:** what we solve and for whom
2. **User stories:** "As a driver, I want … so that …"
3. **Behaviour:** the flow, including edge cases, errors and empty states
4. **Rules:** which rules from [pricing and seats](../product/pricing-and-seats.md)
   or other docs apply; any new rule
5. **Screens:** sketches or descriptions, phone and wide screen
6. **Data and API:** new or changed entities, endpoints, events
7. **Privacy and safety:** personal data touched, who sees it, retention
8. **Texts:** new user-facing strings, Icelandic and English
9. **Testing:** how we will know it works
10. **Out of scope:** what this spec deliberately leaves out

## Index

Specs follow the order in [features](../product/features.md#spec-order).

| # | Spec | Features | Status |
| - | ---- | -------- | ------ |
| 1 | [Sign in, profile, settings and legal acceptance](2026-11-13-sign-in-and-profile.md) | A1, A2, A4, A6 | Approved (2026-11-13) |
| 2 | [Meeting points, place search and their admin](2026-11-13-meeting-points.md) | B1, B2, H1 | Approved (2026-11-13) |
| 3 | [Driver setup and posting a trip with prices](2026-11-13-post-a-trip.md) | A3, C1, C2, C3, C4 | Approved (2026-11-13) |
| 4 | [Search and trip details](2026-11-13-search-and-trip-details.md) | D1, D2, D6 | Approved (2026-11-13) |
| 5 | [Booking and requests](2026-11-13-booking-and-requests.md) | D3, D4, C7 | Approved (2026-11-13) |
| 6 | [Changes and cancellations](2026-11-13-changes-and-cancellations.md) | C5, C6, D5 | Approved (2026-11-13) |
| 7 | [Chat, notifications and reminders](2026-11-13-chat-and-notifications.md) | F1, F2, E1 | Approved (2026-11-13) |
| 8 | [Trip day, reviews and reliability](2026-11-13-trip-day-reviews-and-reliability.md) | E2, E3, E4, G1, G3 | Approved (2026-11-13) |
| 9 | [Safety and moderation](2026-11-13-safety-and-moderation.md) | G2, G4, H2, H3 | Approved (2026-11-13) |
| 10 | [Operator settings and metrics](2026-11-13-operator-settings-and-metrics.md) | H4, H5, H6 | Approved (2026-11-13) |
| 11 | [Privacy self-service](2026-11-13-privacy-self-service.md) | A5 | Approved (2026-11-13) |
| 12 | [Beta access and feedback](2026-11-13-beta-access-and-feedback.md) | J1, J2, J3 | Approved (2026-11-13) |
| 13 | [Payments, refunds, payouts and receipts](2026-11-13-payments.md) | D7, D8, C8, H7 | Approved (2026-11-13) |
| 14 | [Women-only trips](2026-11-13-women-only-trips.md) | G5 | Approved (2026-11-13) |
| 15 | [Visual design system](2026-11-13-visual-design-system.md) | All screens | Approved (2026-11-13) |
| 16 | [One home and simpler flows](2026-11-15-one-home-and-simpler-flows.md) | All screens | Approved (2026-11-15) |
| 17 | [A limit on what one trip brings the driver](2026-11-17-trip-earnings-limit.md) | C2, C3 | Approved (2026-11-17) |
| 18 | [The web app on a laptop](2026-11-18-laptop-layout.md) | All screens | Approved (2026-11-18) |
| 19 | [Sign in with Google and Apple](2026-11-22-google-and-apple-sign-in.md) | A1, A4 | Approved (2026-11-22); built (2026-11-22) |
| 20 | [Email alerts for web members, and an open beta](2026-11-22-email-alerts-and-open-beta.md) | A1, E1, F2, G1, J1 | Approved (2026-11-22); built (2026-11-22) |
| 21 | [A meeting point for every settlement](2026-11-22-meeting-points-for-every-settlement.md) | B1, B2 | Approved (2026-11-22) |
| 22 | [Get back into the console with a text code](2026-11-22-console-passkey-recovery.md) | H1 to H7 | Approved (2026-11-22) |
| 23 | [Google Analytics with consent, and finding PuffinRide on Google](2026-11-22-google-analytics-and-search.md) | J3, the website | Proposed (2026-11-22) |
| 24 | [Emails that look like PuffinRide](2026-11-22-branded-emails.md) | A1, E1, F2, every email | Approved (2026-11-22) |
| 25 | [An email to the operator when new members join](2026-11-23-new-member-emails.md) | H5 | Approved (2026-11-23); built (2026-11-23) |
| 26 | [Sign in with email or Google; a text message only checks the number](2026-11-23-sign-in-without-text-messages.md) | A1, A4, A5 | Approved (2026-11-23); built (2026-11-23) |
| 27 | [Passwords, and Face ID or fingerprint (passkeys)](2026-11-23-passwords-and-passkeys.md) | A1, A4 | Approved (2026-11-23); built (2026-11-23) |
| 28 | [Share a ride on Facebook, Instagram and anywhere else](2026-11-25-share-a-ride.md) | C1, C5, D1, D2 | Proposed (2026-11-25) |
| 29 | [Easier sign-in, with Face ID first](2026-11-25-easier-sign-in.md) | A1, A4 | Approved (2026-11-25) |
| 30 | [An About page, and a footer on the website](2026-11-26-about-page-and-footer.md) | A6, the website | Accepted (2026-11-27) |
| 31 | [One ride, one ticket: the same rules for every screen](2026-11-26-one-ride-one-ticket.md) | All screens | Approved (2026-11-26); built (2026-11-27) |
| 32 | [The Android and iPhone apps in the stores](2026-11-27-phone-apps-in-the-stores.md) | All screens, the phone apps | Proposed (2026-11-27) |
| 33 | [A few small animations on the website and in the apps](2026-11-27-small-animations.md) | All screens | Accepted (2026-11-28) |
| 34 | [The CO2 a shared ride saves](2026-11-28-co2-saved.md) | A2, C5, D2, D4, H4, H5 | Approved (2026-11-28) |
| 35 | [The phone apps, shown on the website](2026-11-28-app-promotion-on-the-website.md) | A6, the website, H4 | Accepted (2026-11-28) |
| 36 | [The front page's banner through the year](2026-11-28-seasonal-banner.md) | The front page | Accepted (2026-11-28) |
| 37 | [Sign in with Apple in the store apps, and ending it with the account](2026-11-28-sign-in-with-apple-in-the-stores.md) | A1, A4, the phone apps | Proposed (2026-11-28) |
| 38 | [New rides on PuffinRide's Facebook Page and Instagram](2026-11-29-new-rides-on-our-facebook-and-instagram.md) | C1, C5, H4 | Approved (2026-11-29) |
| 39 | [Numbered flyers, and which ones bring visitors](2026-12-01-numbered-flyers.md) | J3, H5, the website | Proposed (2026-12-01) |

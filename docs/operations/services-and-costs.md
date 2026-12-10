# Outside services and what they cost

Every outside service PuffinRide uses, what we use it for, and whether it
is paid or free. Prices were checked on 6 December 2026, without VAT unless
a row says so, at 1 US dollar = 126.5 kr and 1 euro = 137 kr. A live copy
with the same rows, where the kr column follows the two rates, is the
[PuffinRide services and costs](https://claude.ai/artifact/NkjYgxJxprquYioGG1z3FK)
sheet.

Add a row here, in the same pull request, when a service is added or
dropped or its plan changes. A new outside service also needs an ADR and,
if it sees personal data, a row in the
[privacy providers list](../compliance/privacy-gdpr.md#providers).

## In short

- **Fixed costs: about 8,300 kr a month** (about $66), most of it Render
  (two copies of the site) and Google Workspace.
- **On top, when used:** text messages (about 7 US cents each) and Render
  build minutes past 500 a month ($5 per 1,000).
- **Paid once:** Google Play's sign-up, $25.
- **Not counted:** your own Claude plan, and your own domain `skinnar.is`.
- 11 of the 24 services are free, and one more (46elks) is ready but not
  in use.

## The services

"About kr a month" spreads a yearly price over 12 months.

### Running the app

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| Render: live site | Runs `puffinride.is`: the app, the website and the console, its database, and the hourly clean-up, in Frankfurt ([ADR 0018](../decisions/0018-hosting-on-render-frankfurt.md), [ADR 0042](../decisions/0042-production-on-render-released-with-a-button.md)) | Paid | Hobby workspace (free), plus app $7, database $6, 5 GB disk $1.50 and the clean-up job a few cents: about $14.60 a month | 1,847 kr |
| Render: test site | Runs `staging.puffinride.is`, where every change is tried before a release | Paid | The same plans: about $14.60 a month | 1,847 kr |
| Render: build minutes | Builds each new version of the site | Pay per use | 500 minutes a month free, then $5 per 1,000 | Varies |
| Hetzner Object Storage | Keeps meeting point photos and profile photos, in Nuremberg ([ADR 0037](../decisions/0037-photo-storage-in-nuremberg.md)) | Paid | €6.49 a month for the whole account, with 1 TB of storage and 1 TB of traffic | 889 kr |
| Sentry | Error reports from the website and the apps, and the check that the site is up, EU region ([ADR 0020](../decisions/0020-error-tracking-with-sentry-eu.md)) | Free | Developer plan: 1 user, 5,000 errors, 1 uptime monitor | 0 kr |

### Messages

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| Vonage | Text messages: checks a new member's phone number once, and a few alerts (a driver cancelled, a departure moved, a safety report to the operator) ([ADR 0023](../decisions/0023-sms-with-vonage.md), [ADR 0046](../decisions/0046-sign-in-by-email-code-and-text-only-to-check-the-number.md)) | Pay per use | Prepaid credit, about 7 US cents a text to Iceland | Varies |
| 46elks | Backup for text messages if Vonage stops working | Not in use | Pay per text, only once switched on | 0 kr |
| Mailjet | Sends every email: sign-in codes, booking news, reminders and "How was your trip?" ([ADR 0027](../decisions/0027-email-through-mailjet.md)) | Free | Free plan: 6,000 emails a month, at most 200 a day | 0 kr |

### Addresses and email

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| ISNIC: `puffinride.is` | The address `puffinride.is` and its DNS records | Paid | 8,220 kr a year with VAT; DNS hosting is free | 685 kr |
| Cloudflare: `puffinride.com` | Holds `puffinride.com`, which sends visitors on to `puffinride.is` | Paid | About $11.17 a year (the registry's price); the forwarding is on the free plan | 118 kr |
| Google Workspace | Email for `admin@puffinride.is`, and `hello@` (the sender with the puffin picture, which refuses replies) | Paid | Business Starter, 2 users, €6.80 per user a month | 1,863 kr |
| ISNIC: `skinnar.is` | Martin's own domain; the test site's old address, `staging.skinnar.is`, still points there | Paid | 8,220 kr a year with VAT | Not counted |

### Phone apps

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| Apple Developer Program | The App Store, TestFlight, Sign in with Apple and push to iPhones, in Martin's name until the company exists ([ADR 0051](../decisions/0051-store-apps-in-martins-name-until-the-company.md)) | Paid | $99 a year | 1,044 kr |
| Google Play Console | The Android app store | Paid once | $25 once, to sign up | Not monthly |
| Expo (EAS) | Builds the iPhone and Android apps, sends them small updates without the stores, and sends push notifications ([ADR 0026](../decisions/0026-push-through-expo.md)) | Free | Free plan: 15 iPhone and 15 Android builds a month, updates to 1,000 users a month; push is free | 0 kr |
| Firebase (Google) | Delivers push notifications to Android phones; Expo hands them over | Free | Spark plan | 0 kr |

### Sign-in, website and social media

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| Google Cloud | The "Sign in with Google" button ([ADR 0034](../decisions/0034-google-and-apple-sign-in-through-our-api.md)); Sign in with Apple comes with the Apple Developer Program | Free | Free | 0 kr |
| Google Analytics | Counts visits to the website, only after a visitor says yes ([ADR 0045](../decisions/0045-google-analytics-on-the-website-after-consent.md)) | Free | Free | 0 kr |
| Google Search Console | Shows how Google finds and lists the website | Free | Free | 0 kr |
| Bing Webmaster Tools | The same for Bing, which some AI search tools use | Free | Free | 0 kr |
| Meta (Facebook and Instagram) | Our Facebook Page and Instagram, and the Meta app that will post each new ride ([ADR 0058](../decisions/0058-post-new-rides-through-metas-graph-api.md)) | Free | Free | 0 kr |

### Building it

| Service | What we use it for | Paid or free | Plan and price | About kr a month |
| --- | --- | --- | --- | --- |
| GitHub | Keeps all code and documents, runs the automatic checks, and has the "Release to production" button | Free | Free plan; the repository is public, so the checks cost nothing | 0 kr |
| Claude (Anthropic) | Writes the code, documents and designs with Martin | Paid | Martin's own Claude plan: Pro, or Max at $100 or $200 a month | Not counted |
| OpenStreetMap (Geofabrik) | Road data for distances, and our own map of Iceland ([ADR 0024](../decisions/0024-own-simple-map-of-iceland.md), [ADR 0031](../decisions/0031-distances-from-our-own-road-file.md)) | Free | Open data; we credit OpenStreetMap | 0 kr |

Render puts Cloudflare in front of both sites; that is part of Render's
price, and we hold no Cloudflare account for it. MapTiler
([ADR 0021](../decisions/0021-map-tiles-from-maptiler.md)) is no longer
used: our own map replaced it.

## Things to check

These could not be seen from here, or differ from what our notes say.

1. **Sentry:** the free plan includes 1 uptime monitor and we have 2 (test
   and live site). Check that the live site's monitor still runs.
2. **Google Workspace:** if its 14-day free trial began on 22 November,
   billing starts about now. Paying month to month costs a little more
   than the yearly price of €6.80 per user.
3. **Hetzner:** our older docs say about €5 a month; Hetzner's price list
   now says €6.49.
4. **Mailjet and Expo:** check that both are still on their free plans.
   Claude cannot see the Expo account.
5. **Vonage:** its exact price for a text to Iceland is in its dashboard;
   7 US cents is the going rate (Twilio lists $0.072).
6. **Cloudflare:** check the renewal date of `puffinride.com`.
7. **Bing Webmaster Tools:** still to set up, with **Import from Google
   Search Console**.
8. **Meta:** posting each new ride is built but not switched on; the live
   site had no Meta token on 6 December.

## Costs that may come later

- **Render Pro workspace**, $25 a month: 7 days of database backups
  instead of 3, which ADR 0018 recommends for the live site
  ([production runbook](production.md#upgrade-to-render-pro)).
- **Mailjet Starter**, from €7.20 a month, once we send more than 200
  emails a day.
- **Expo Starter**, $19 a month, if app builds wait too long or pass the
  free limits.
- **The company's own Apple account**, $99 a year, once the ehf. exists
  ([ADR 0051](../decisions/0051-store-apps-in-martins-name-until-the-company.md)).
- **A payment provider** with milestone 15, paid per payment.
- **GitHub Actions**, roughly $60 to $90 a month, only if the repository
  ever became private.

## Where the figures come from

- Render: the plans of both sites' services and databases, read in Render
  on 6 December 2026, and [Render's prices](https://render.com/pricing).
- [Hetzner Object Storage prices](https://www.hetzner.com/storage/object-storage/pricing/)
  and [how it is billed](https://docs.hetzner.com/storage/object-storage/overview)
  (one base price for the whole account).
- [Sentry](https://sentry.io/pricing/), [Mailjet](https://www.mailjet.com/pricing?currency=eur),
  [Expo](https://expo.dev/pricing) and [Google Workspace](https://workspace.google.com/intl/en_ie/pricing?region=IE)
  price pages.
- [ISNIC's fees](https://www.isnic.is/en/payments?tab=isk).
- [Google Play's sign-up fee](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en).
- `.com` at Cloudflare: the registry's price from 1 November 2026 plus
  ICANN's fee, as reported by
  [LeanOps](https://leanopstech.com/blog/domain-renewal-price-comparison/).
- Texts to Iceland: [Twilio's price for Iceland](https://www.twilio.com/en-us/sms/pricing/is)
  as the going rate.
- [Claude's Max plans](https://support.claude.com/en/articles/11049744-how-much-does-the-max-plan-cost).
- Exchange rates: Wise's mid-market rates on 5 to 6 December 2026.

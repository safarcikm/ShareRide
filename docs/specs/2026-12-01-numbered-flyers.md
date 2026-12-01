# Spec 39: Numbered flyers, and which ones bring visitors

**Owner:** Martin · **Date:** 2026-12-01 · **Status:** Proposed (asked for
by Martin, 2026-12-01, in the project thread). Build plan:
[docs/plans/2026-12-01-numbered-flyers.md](../plans/2026-12-01-numbered-flyers.md).

Amends: [spec 10](2026-11-13-operator-settings-and-metrics.md) (one more
console page, next to the weekly figures). No new setting, service,
dependency or personal data, so no ADR.

## 1. Problem and goal

Martin, 2026-12-01: "can u make me one A5 flyer that I can print, it should
contain Icelandic first and English as well and QR code, is it possible to
make the qr codes unique so I can know which flyers are bringing most
traffic?", then "I mean individual flyer", "Yes, I need just one flyer for
now (with multiple QR) lets say 100pcs".

**Goal:** one A5 flyer, printed in 100 copies, each with a QR code of its
own and its number printed small in a corner; the website counts the scans of each
number, and the console shows them, with a note of where each flyer is, so
Martin sees which places bring visitors.

![Flyer number 001 in its three looks: dark by day, dark at night and light](images/numbered-flyers/1-flyer-001.webp)

## 2. User stories

- As Martin, I print 100 copies of one flyer, each with its own code.
- As Martin, I note in the console where I put flyer 037.
- As Martin, putting a flyer up, I scan it with my phone's camera and
  write where it is, without reading its number.
- As Martin, I see how often each flyer was scanned, in all and in the last
  7 days, and which bring the most.
- As someone who scans a flyer, I land on the front page straight away, in
  my phone's language, and nothing about me is kept.

## 3. Behaviour

### 3.1 How it is usually done

1. **Campaign tags only** (`?utm_content=037`): Google Analytics shows them,
   but only for visitors who accept its cookies (spec 23, R23.1), so it
   undercounts by however many refuse. Kept as a second view (3.3).
2. **A link shortener** (Bitly and the like): counts every scan, but is a
   new service, sees every visitor's address and can lapse with its plan.
3. **Count on our own server**, by number and day, with nothing about the
   visitor. **Chosen**: every scan counts, no new service, no consent
   needed as nothing is stored on the phone or about the person.

### 3.2 The flyer

One side of A5 (148 × 210 mm, 3 mm bleed): PuffinRide's logo, "Verum
samferða" / "Share your ride", what PuffinRide is in the words people
search for, on a green label ("Samakstur um allt Ísland" / "Carpooling
across Iceland", Martin: "nobody knows what PuffinRide is"), a card for
passengers ("Vantar þig far?" / "Need a ride?") and one for drivers ("Ertu
að keyra hvort sem er?" / "Driving anyway?"), "Yfir 100 mótsstaðir um allt
land" / "100+ meeting points around Iceland" and "Opið öllum" / "Open to
everyone", the yellow car with two puffins on the road from Reykjavík to
Akureyri, and in the green footer the QR code, "Skannaðu og finndu far" /
"Scan to find a ride", puffinride.is and the App Store and Google Play
badges (Martin: Google Play too, before the app is there). Icelandic first,
English under it. Nothing about payments or fees (Martin's rule for
marketing). Before Martin accepted it, a second designer (Fable) laid it
out again with the same words.

The number is printed only small and pale in the footer's bottom right
corner ("037", 2 mm high, a little lighter than the footer): Martin asked
for it to be near invisible. The code is what tells the flyers apart; the
small number is there for a code that no longer scans.

Three looks, the same words: light (the site's day colours), dark by day
(the app's dark background around the land by day; Martin: "a dark theme
but not necessarily night") and dark at night (the site's night colours,
with stars, the northern lights and the moon). The code stays black on a
white card in all of them, since some phones do not read a light code on
dark.

Files in [marketing/numbered-flyer/](../../marketing/numbered-flyer/README.md),
for each look: a CMYK PDF for a print shop and an A4 PDF for a home
printer (two different numbers on each sheet).

### 3.3 The address on the code

Flyer 37's code holds `https://puffinride.is/?f=037`: the front page with
the flyer's number, at least three digits. A query on the front page, not
a path of its own, so the code opens the front page on any version of the
website: flyers can be printed before this is released, and keep working
if the count is ever taken away.

When the website is asked for `/` with `f`:

- `f` is a number from 1 to 9999 (one to four digits): a GET counts one
  scan for that number on today's date in Iceland, then the browser is sent
  (302) to `/?utm_source=flyer&utm_medium=qr&utm_campaign=flyers&utm_content=037`,
  so a reload or a shared link does not count again, and Google Analytics
  sees the flyer for visitors who accept it. Other query values (such as
  `lang`) go along.
- Anything else in `f`: the same redirect without the tags, and no count.
- A HEAD is redirected but not counted. The redirect is never cached
  (`no-store`) and is not indexed.
- The count is written apart from the answer: a database that fails
  loses the scan, never the visitor's page. Scans that come while a write
  runs are added up and go in the next one, so a flood of requests holds
  at most one database connection.

### 3.4 What is counted

One row per number and day: the number, the day and how many scans.
Nothing else: no time of day, address, browser, cookie or account. Anyone
can type a number into the address, so the figures are a guide, not a
proof. Kept while the service runs.

### 3.5 The console's Flyers page

In the menu after Metrics and Corridors: Flyers.

- The scans in all, and in the last 7 days (today and the 6 days before,
  in Iceland).
- A table: Nr, Where it is, Scans, Last 7 days, Last scan (date). One row
  for each number that was scanned or has a note, the most scanned first,
  then by number.
- "Where it is": a short note of the operator's, at most 80 characters,
  such as "Bónus Hella, notice board". A form above the table takes a number
  and a note; Save keeps it, an empty note removes it. Each row's Edit
  button fills the form with that row. Each change goes in the audit log
  (`flyer.place_set`, `flyer.place_removed`). No names of people.
- What the page says about counting: a scan is counted when someone opens
  the flyer's code; nothing about the person is kept.

### 3.6 Putting flyers up: noting a place by scanning

Martin, 2026-12-01: "the numbering could be invisible and I could have a
simple tool where I register where the individual poster is". The number
on the flyer is small (3.2), so the operator notes a flyer by scanning its
code with their phone, as anyone would:

- The Flyers page has a box, "Putting flyers up", with **Start placing
  flyers**. It puts that browser in placing mode: a cookie,
  `sr_placing_flyers=1`, for the whole site (`Path=/`), 12 hours,
  `SameSite=Lax` (sent when the camera opens the address), `Secure` on
  https. It holds nothing else. **Stop placing flyers** removes it; the box
  says when it is on, and that it ends by itself. The box comes after the
  form, so on a phone a scanned flyer's form is at the top, and it shows
  even when the list could not be loaded, so placing can always be
  stopped.
- In placing mode a flyer's address sends the browser to
  `/admin/flyers?number=037` instead of the front page, and the scan is
  not counted: the operator's own scans would make a flyer look busier
  than it is (R39.6). A value that is not a flyer's number still goes to
  the front page.
- The Flyers page opened with `number` fills the form with that flyer's
  number and its note so far, puts the cursor in the note and says
  "Flyer 037 scanned. Write where it is, then save." (A phone may still
  want a tap in the note before its keyboard opens.) The address then
  loses `number`, so loading the page again does not fill it again. Not
  signed in (the console's session ends after 30 minutes idle), the
  sign-in page comes first, then this. After a save in placing mode the
  cursor does not go to the number, so no keyboard opens: the next flyer
  comes from the camera.
- A phone's camera opens a code in the phone's default browser, so placing
  mode is started in that browser; the box says so.
- No QR reader in the console: the phone's camera reads the code, so no
  new library and no camera permission.

Why a cookie of its own and not the console's session: the session's
cookie is sent only to `/admin/v1`, so the front page cannot see who is
signed in, and it need not. Placing mode says only "this browser is
putting flyers up"; anyone who sets it in their own browser gets the
console's sign-in page and an uncounted scan, nothing more.

It relies on the console being on the website's own host, as now: the
cookie has no `Domain` and the redirect is the relative `/admin/flyers`.
When the console moves to a host name of its own (ADR 0028, milestone 12),
placing mode needs the cookie on `puffinride.is` for both hosts and a
redirect to the console's origin (`ADMIN_ORIGIN`); until then it would
quietly stop, and scans would count and open the front page.

### 3.7 More flyers later

`sh marketing/numbered-flyer/src/build.sh <python> <build dir> <out dir> 201 300 dark`
draws the next hundred. The numbers go up to 9999; the website counts any
of them without a change. The first print run (2026-12-01) is 001 to 200,
for 115 g Magno Satin, with the QR code in black ink alone.

## 4. Rules

| # | Rule |
| - | ---- |
| R39.1 | A flyer's code holds `https://puffinride.is/?f=<number>`, the number with at least three digits; that address must keep opening the front page. |
| R39.2 | A GET of `/` with a number from 1 to 9999 in `f` counts one scan for that number on today's date in Iceland; then the browser goes on to the front page with the flyer's campaign tags. Nothing else counts. |
| R39.3 | A flyer scan row holds the number, the day and the count: nothing about the visitor or their request. |
| R39.4 | A failed count never changes the visitor's answer. |
| R39.5 | The console shows each number's scans in all and in the last 7 days, and the operator's note of where it is; a note change is audited. |
| R39.6 | In placing mode (the `sr_placing_flyers` cookie is `1`), a flyer's address opens that flyer's note in the console and counts nothing. |

## 5. Screens

1. [The flyer, number 001, in its three looks](images/numbered-flyers/1-flyer-001.webp).
2. The console's Flyers page, with made-up figures:
   [English](images/numbered-flyers/2-console-flyers.webp) and
   [Icelandic](images/numbered-flyers/3-console-flyers-is.webp).
3. [On a phone putting flyers up, just after flyer 037 was scanned](images/numbered-flyers/4-console-flyer-scanned-phone.webp)
   (3.6).

## 6. Data and API

- `flyer_scans` (number 1 to 9999, day, scans; key: number and day). Like
  the search log, it has no `created_at` or `updated_at`, so no row says
  when in the day a scan was.
- `flyers` (number, place 1 to 80 characters, `created_at`, `updated_at`):
  the operator's notes.
- `GET /admin/v1/flyers`: the totals and the rows of 3.5.
- `PUT /admin/v1/flyers/{number}` with `{ place }`: keeps the note, or
  removes it when `place` is empty; 400 for a number outside 1 to 9999 or a
  note over 80 characters.

## 7. Privacy and safety

Not personal data by design (record of processing in
[privacy-gdpr.md](../compliance/privacy-gdpr.md)): a count per printed
flyer and day, like the search log. Nothing is stored on the visitor's
device, so no consent is asked; Google Analytics still loads only after
consent (R23.1). The placing cookie (3.6) is set only on the operator's
own press, on their own browser, holds no ID and is needed for what they
asked; visitors never get it. Render's own request log sees the request, as it sees
every request to the website (its row under Providers). The operator's
notes name places, never people.

## 8. Texts

Console, in English and Icelandic: `admin.flyers.*`. The flyer's own texts
are in `marketing/numbered-flyer/src/flyer.py`.

## 9. Testing

- Domain: which `f` values are a flyer's number, the label and the
  landing address.
- API: `/?f=037` counts and redirects; other values, HEAD and a failing
  count do not count; the console's list and notes, with the audit log
  (integration).
- Console: the page lists the rows, saves and removes a note; placing
  mode starts and stops; a scanned flyer fills the form (3.6).
- API: in placing mode a flyer's address opens the console and counts
  nothing; any other cookie value counts as usual.
- The flyer: each of the 100 codes decodes to its own address (checked
  with OpenCV when it was drawn).

## 10. Out of scope, later

- Counting sign-ups or bookings that came from a flyer: it would tie a
  flyer to a person.
- A numbered series per place (such as 100 to 199 for Akureyri): the
  numbers and notes already allow it.

## Decisions

None open. The way to count (3.1) follows Martin's ask for unique codes;
the address shape (3.3) is fixed once flyers are printed.

# Plan: Numbered flyers, and which ones bring visitors

**Spec:** [spec 39](../specs/2026-12-01-numbered-flyers.md) · **Date:** 2026-12-01

**Goal:** one A5 flyer in 100 numbered copies, each with its own QR code;
the website counts each code's scans and the console shows them, with a
note of where each flyer is.

## Global constraints

- One pull request: the spec, this plan, the code and the flyer files, so
  Render builds once. Merging changes nothing a visitor sees: a flyer's
  address opens the front page before and after.
- Test first for every task. Console texts in English and Icelandic.
  Nothing about the visitor is stored (R39.3).
- The printed address `https://puffinride.is/?f=<nnn>` never changes
  (R39.1).

## Task 1: the flyer

**Files:** `marketing/numbered-flyer/src/flyer.py`, `two_up.py`,
`build.sh`, the PDFs and the preview; `marketing/README.md`.

- [x] One side of A5 with 3 mm bleed, the launch ads' parts, fonts and
  colours; the code and "Nr. 037" in the footer.
- [x] A 100-page CMYK print PDF, a 50-page two-per-A4 home PDF and a PNG
  preview; every code checked with OpenCV.

## Task 2: the rules

**Files:** `packages/domain/src/flyers.ts` (new) and its test.

- [x] `flyerNumberOf`, `flyerLabel`, `flyerCampaignTags`,
  `flyerLandingQuery`, `flyerPlaceOf`, `flyerRecentFrom`.

## Task 3: the tables

**Files:** `packages/db/src/schema/flyers.ts` (new), the migration
`0071_flyers.sql`, `personal-data.ts`.

- [x] `flyer_scans` (number, day, scans) and `flyers` (number, place),
  both listed as not about a person.

## Task 4: counting on the website

**Files:** `apps/api/src/modules/flyers/scans.ts` (new), `web-app.ts`,
`app.ts` and their tests.

- [x] `/` with `f`: count a GET with a number, then redirect with the
  campaign tags; never fail the visitor. One write at a time, scans that
  come meanwhile added up for the next (code review).

## Task 5: the console

**Files:** `packages/contracts/src/admin-flyers.ts` (new),
`apps/api/src/modules/flyers/service.ts` and `admin-routes.ts` (new), the
integration test, `apps/admin/src/pages/flyers/` (new), `sections.ts`,
`packages/i18n` texts.

- [x] `GET /admin/v1/flyers` and `PUT /admin/v1/flyers/{number}`, audited.
- [x] The Flyers page: totals, the note form, the table with Edit.

## Task 6: docs

- [x] Spec 39 with pictures, the operator console guide, the record of
  processing, the changelog.

## Task 7: after Martin's first look (spec 39, 3.2 and 3.6)

Martin: "propose dark theme", "the numbering could be invisible", "a
simple tool where I register where the individual poster is", "id like to
see keywords like carpooling" and "the qr code had like a square glitch".

- [x] The flyer: a carpooling line, a dark look, the number small and pale
  in a corner, the QR card's corners fixed; every code read back.
- [x] Placing mode: `flyerPlacingCookie`, `flyerPlacingPath` and
  `flyerScannedOf` in the domain; the web app sends a flyer's address to
  the console uncounted in placing mode (R39.6); the Flyers page's
  "Putting flyers up" box, and the form filled from `?number=`. Tests
  first in each.

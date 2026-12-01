# Numbered A5 flyer

One flyer for PuffinRide, printed in numbered copies: every copy has a QR
code of its own and its number under it, so the console's Flyers page
shows which flyers bring visitors
([spec 39](../../docs/specs/2026-12-01-numbered-flyers.md)). Made
2026-12-01.

![Flyer number 001](preview-a5-001.png)

## The files

| File | What |
| ---- | ---- |
| `puffinride-flyer-a5-001-100-print-cmyk.pdf` | For a print shop: 100 pages, flyers 001 to 100, one side each, A5 (148 × 210 mm) with 3 mm bleed on every side (154 × 216 mm, TrimBox set), CMYK, fonts embedded. Ask for "variable data", one page per copy, single-sided. |
| `puffinride-flyer-a5-001-100-two-per-a4-home.pdf` | For a home printer: 50 A4 pages, two flyers side by side (001 and 002, then 003 and 004 ...), at 94 % so the printer's margins do not cut them. Print at actual size and cut down the dashed line. |
| `preview-a5-001.png` | Flyer 001 at 150 dpi, to look at. |

## What it says

Icelandic first, English under it. "Verum samferða" / "Share your ride";
a card for passengers ("Vantar þig far?" / "Need a ride?") and one for
drivers ("Ertu að keyra hvort sem er?" / "Driving anyway?"); "Yfir 100
mótsstaðir um allt land" / "100+ meeting points around Iceland"; the
yellow car with two puffins between Reykjavík and Akureyri; and in the
green footer the QR code, "Nr. 001", "Skannaðu og finndu far" / "Scan to
find a ride" and puffinride.is. Nothing about payments or fees.

## The codes

Flyer 37's code holds `https://puffinride.is/?f=037`. The website counts
the scan for number 37 and opens the front page, in the phone's language.
The address opens the front page even on a website that does not count,
so flyers can be printed at any time. Note where each one goes on the
console's Flyers page.

## More copies

```sh
sh src/build.sh <python with segno and pikepdf> <build dir> <out dir> 101 200
```

draws flyers 101 to 200 (numbers go up to 9999; the website needs no
change). It needs Node.js with Playwright and Ghostscript, and reuses the
launch ads' drawing parts and fonts in `../launch-ads/src/`. The words are
in `src/flyer.py`.

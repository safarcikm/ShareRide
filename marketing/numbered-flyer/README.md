# Numbered A5 flyer

One flyer for PuffinRide, printed in numbered copies: every copy has a QR
code of its own, so the console's Flyers page shows which flyers bring
visitors ([spec 39](../../docs/specs/2026-12-01-numbered-flyers.md)). Made
2026-12-01, in a light and a dark look with the same words. Martin chose
the dark look for the first print run: 200 copies on 115 g Magno Satin.

![Flyer number 001, light](preview-a5-001.png)
![Flyer number 001, dark](preview-a5-dark-001.png)

## The files

| File | What |
| ---- | ---- |
| `puffinride-flyer-a5-dark-001-200-print-cmyk.pdf` | Dark, for a print shop: 200 pages, flyers 001 to 200, one side each, A5 (148 × 210 mm) with 3 mm bleed on every side (154 × 216 mm, TrimBox set), CMYK, fonts embedded. Ask for "variable data" (digital print), one page per copy, single-sided, cut to A5. The night sky takes up to 289 % ink in all, under the 300 % that coated paper such as Magno Satin takes. The QR code is 100 % black ink alone, so it stays sharp even if the plates are a hair apart. |
| `puffinride-flyer-a5-dark-001-200-two-per-a4-home.pdf` | Dark, for a home printer: 100 A4 pages, two flyers side by side (001 and 002, then 003 and 004 ...), at 94 % so the printer's margins do not cut them. Print at actual size and cut down the dashed line. It uses a lot of ink and may wet thin paper. |
| `puffinride-flyer-a5-001-100-print-cmyk.pdf` | Light, for a print shop, as the dark one: 100 pages, flyers 001 to 100, up to 267 % ink. |
| `puffinride-flyer-a5-001-100-two-per-a4-home.pdf` | Light, for a home printer: 50 A4 pages, as the dark one. |
| `preview-a5-001.png`, `preview-a5-dark-001.png` | Flyer 001 in each look at 150 dpi, to look at. |

## What it says

Icelandic first, English under it. "Verum samferða" / "Share your ride";
what PuffinRide is, "Samakstur um allt Ísland · Carpooling across
Iceland"; a card for passengers ("Vantar þig far?" / "Need a ride?") and
one for drivers ("Ertu að keyra hvort sem er?" / "Driving anyway?"); "Yfir
100 mótsstaðir um allt land" / "100+ meeting points around Iceland"; the
yellow car with two puffins between Reykjavík and Akureyri (at night with
stars, the northern lights and the moon); and in the green footer the QR
code, "Skannaðu og finndu far" / "Scan to find a ride" and puffinride.is.
Nothing about payments or fees.

## The codes

Flyer 37's code holds `https://puffinride.is/?f=037`. The website counts
the scan for number 37 and opens the front page, in the phone's language.
The address opens the front page even on a website that does not count,
so flyers can be printed at any time. Note where each one goes on the
console's Flyers page.

The number is printed only small and pale in the footer's bottom right
corner ("037"), so it hardly shows; it is there for a code that no longer
scans. The code stays black on a white card in both looks; in the print
PDFs it is black ink alone (`finish_pdf.py --black-k`). Every code in both
looks was read back with OpenCV and holds its own number.

## More copies

```sh
sh src/build.sh <python with segno and pikepdf> <build dir> <out dir> 201 300 dark
```

draws flyers 201 to 300 in the dark look (`light` is the default; numbers
go up to 9999; the website needs no change). It needs Node.js with
Playwright and Ghostscript, and reuses the launch ads' drawing parts and
fonts in `../launch-ads/src/`. The words and both looks' colours are in
`src/flyer.py`.

Before a print file goes to the print shop, check it:

```sh
python src/check_print.py puffinride-flyer-a5-dark-201-300-print-cmyk.pdf 201 300
```

reads every page's code back and checks, on the first page, that the code
is black ink alone and that no spot takes 300 % ink or more. It needs
`opencv-python-headless`, `numpy` and `Pillow`, Poppler and Ghostscript.

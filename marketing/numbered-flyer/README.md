# Numbered A5 flyer

One flyer for PuffinRide, printed in numbered copies: every copy has a QR
code of its own, so the console's Flyers page shows which flyers bring
visitors ([spec 39](../../docs/specs/2026-12-01-numbered-flyers.md)). Made
2026-12-01 in three looks with the same words: light, dark by day and dark
at night. The first print run is 200 copies on 115 g Magno Satin.

Before Martin accepted the design, a second designer (Fable) laid it out
again with the same words: a bigger title and address, and the carpooling
line on a label ([before and after](compare-2026-12-01-current-vs-proposal.png)).
Then Martin asked for a dark look that is not night
([night and by day](compare-2026-12-01-night-vs-dark-day.png)), the App
Store and Google Play badges at the bottom (Google Play before the app is
there), the lupines apart from the pins and lower mountains, clear of the
words ([the three looks](compare-2026-12-01-three-looks.png)).

![Flyer number 001, dark by day](preview-a5-dark-day-001.png)
![Flyer number 001, dark at night](preview-a5-dark-001.png)
![Flyer number 001, light](preview-a5-001.png)

## The files

| File | What |
| ---- | ---- |
| `puffinride-flyer-a5-dark-day-001-200-print-cmyk.pdf` | Dark by day, for a print shop: 200 pages, flyers 001 to 200, one side each, A5 (148 × 210 mm) with 3 mm bleed on every side (154 × 216 mm, TrimBox set), CMYK, fonts embedded. Ask for "variable data" (digital print), one page per copy, single-sided, cut to A5. It takes up to 296 % ink in all (the stores' black badges), under the 300 % that coated paper such as Magno Satin takes. The QR code is 100 % black ink alone, so it stays sharp even if the plates are a hair apart. |
| `puffinride-flyer-a5-dark-day-001-200-two-per-a4-home.pdf` | Dark by day, for a home printer: 100 A4 pages, two flyers side by side (001 and 002, then 003 and 004 ...), at 94 % so the printer's margins do not cut them. Print at actual size and cut down the dashed line. It uses a lot of ink and may wet thin paper. |
| `puffinride-flyer-a5-dark-001-200-print-cmyk.pdf`, `...-two-per-a4-home.pdf` | Dark at night, the same way: 200 flyers. |
| `puffinride-flyer-a5-001-100-print-cmyk.pdf`, `...-two-per-a4-home.pdf` | Light, the same way: 100 flyers. |
| `preview-a5-dark-day-001.png`, `preview-a5-dark-001.png`, `preview-a5-001.png` | Flyer 001 in each look at 150 dpi, to look at. |

The same number holds the same code in every look, so a flyer's scans
count the same whichever look it is printed in.

## What it says

Icelandic first, English under it. "Verum samferða" / "Share your ride";
what PuffinRide is, on a green label: "Samakstur um allt Ísland" /
"Carpooling across Iceland"; a card for passengers ("Vantar þig far?" /
"Need a ride?") and one for drivers ("Ertu að keyra hvort sem er?" /
"Driving anyway?"); under them "Yfir 100 mótsstaðir um allt land" / "100+
meeting points around Iceland" and "Opið öllum" / "Open to everyone"; the
yellow car with two puffins between Reykjavík and Akureyri (by day with
the sun, or at night with stars, the northern lights and the moon); and in
the green footer the QR code, "Skannaðu og finndu far" / "Scan to find a
ride", a large puffinride.is and the App Store and Google Play badges.
Nothing about payments or fees.

The badges are the stores' own files, as the website uses them
(`apps/mobile/assets/app-promotion/`, [spec
35](../../docs/specs/2026-11-28-app-promotion-on-the-website.md)): App
Store first, 10 mm high (Apple's least in print), a quarter of their height
apart, unchanged.

## The codes

Flyer 37's code holds `https://puffinride.is/?f=037`. The website counts
the scan for number 37 and opens the front page, in the phone's language.
The address opens the front page even on a website that does not count,
so flyers can be printed at any time. Note where each one goes on the
console's Flyers page.

The number is printed only small and pale in the footer's bottom right
corner ("037"), so it hardly shows; it is there for a code that no longer
scans. The code (37 mm) stays black on a white card in every look; in the
print PDFs it is black ink alone (`finish_pdf.py --black-k`). Every code in
every look was read back with OpenCV and holds its own number.

## More copies

```sh
sh src/build.sh <python with segno and pikepdf> <build dir> <out dir> 201 300 dark-day
```

draws flyers 201 to 300 in the dark look by day (`light` is the default,
`dark` is the night; numbers
go up to 9999; the website needs no change). It needs Node.js with
Playwright and Ghostscript, and reuses the launch ads' drawing parts and
fonts in `../launch-ads/src/` and the stores' badges in
`../../apps/mobile/assets/app-promotion/`. The words and the looks' colours
are in `src/flyer.py`.

Before a print file goes to the print shop, check it:

```sh
python src/check_print.py puffinride-flyer-a5-dark-day-201-300-print-cmyk.pdf 201 300
```

reads every page's code back and checks, on the first page, that the code
is black ink alone and that no spot takes 300 % ink or more. It needs
`opencv-python-headless`, `numpy` and `Pillow`, Poppler and Ghostscript.

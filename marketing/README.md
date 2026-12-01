# Marketing

Pictures and texts made for PuffinRide outside the app, with the scripts
that draw them, so any text can be changed and the pictures drawn again.
Everything here keeps to Martin's rules for marketing: never a word about
payments or fees, no Meta Pixel, and every claim true to the app on
puffinride.is today.

| Folder | What | Made |
| ------ | ---- | ---- |
| `launch-ads/` | Facebook and Instagram ads (square, feed, story) in Icelandic and English, the Facebook cover and an A5 flyer with a QR code. Texts and tagged links in [ad-texts.md](launch-ads/ad-texts.md) | 2026-11-22 |
| `social-pages/` | The Facebook Page and Instagram profile kit: profile picture, highlight covers, the first seven posts, a welcome story, a 15-second reel (MP4), and the texts (names, bios, captions, hashtags, alt text, a four-week plan, Messenger replies and the setup checklist) in [texts.md](social-pages/texts.md) | 2026-11-25 |
| `stores/` | The App Store and Google Play pages: texts in Icelandic and English, framed screenshots at each store's size, the Play feature graphic and icon, the privacy and data safety answers, the age rating and the notes for the reviewers ([README](stores/README.md)) | 2026-11-27 |
| `door-drop/` | What it costs to put the A5 flyer through every letterbox in Iceland, the capital area or the towns on Route 1: households, Póstdreifing and Pósturinn delivery, printing, with sources, in [README.md](door-drop/README.md) | 2026-11-28 |
| `search/` | Being found on Google for our name and in AI answers: Martin's Search Console and Bing steps, and honest places to be mentioned and linked from, in [README.md](search/README.md) | 2026-11-28 |
| `numbered-flyer/` | One A5 flyer in Icelandic and English, drawn in numbered copies (001 to 200 for the first print run), each with a QR code of its own so the console's Flyers page shows which flyers bring visitors, and the App Store and Google Play badges; light, dark by day and dark at night looks, print and home PDFs, in [README.md](numbered-flyer/README.md) | 2026-12-01 |

## Drawing them again

The pictures are HTML and SVG drawn by Python scripts and turned into PNG
or PDF by Chromium with Playwright. They use the app's fonts, Fredoka and
Nunito (SIL Open Font License, licences in `launch-ads/src/fonts/`), and the
same puffins and Beetle-style car as the site.

- **Launch ads and flyer:** `sh launch-ads/src/build_all.sh <python> <build dir> <out dir>`.
  The Python needs `segno` and `pikepdf`; the CMYK flyer needs Ghostscript.
- **Page kit:** `sh social-pages/src/build.sh <build dir> <out dir> [names]`,
  for example `post-04-safety-en` to draw only that post. The meeting points
  map comes from `social-pages/src/iceland-map.json`; after the points
  change, run `node social-pages/src/export_map.ts` to write it again from
  the app's map and `packages/db/src/places/*.csv`.
- **Numbered flyer:** `sh numbered-flyer/src/build.sh <python> <build dir> <out dir> [first] [last] [light|dark]`,
  1 to 100 in the light look by default; the same Python, Playwright and Ghostscript.
- **Store pages:** `sh stores/src/build.sh stores/screens <build dir> stores`,
  after a "store" run of Phone apps; see [stores/README.md](stores/README.md).
- **Reel:** `sh social-pages/src/reel.sh <build dir> <out dir> [is|en]` plays
  the reel's animation frame by frame in Chromium and makes the MP4 with
  ffmpeg (H.264, 30 frames a second, a silent sound track), about a minute
  a language. The words and timings are in `social-pages/src/reel.py`.

Then copy the new pictures over the old ones here, in the same pull request
as the script change.

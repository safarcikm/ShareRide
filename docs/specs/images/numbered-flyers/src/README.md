# How these pictures were made

- `1-flyer-001.webp`: `marketing/numbered-flyer/preview-a5-dark-day-001.png`,
  `preview-a5-dark-001.png` and `preview-a5-001.png`, the flyer's own
  previews (see that folder's README), side by side, made smaller as WebP.
- `2-console-flyers.webp`, `3-console-flyers-is.webp` and
  `4-console-flyer-scanned-phone.webp`: build the console
  (`pnpm --filter @shareride/admin exec vite build --outDir <dir>`), then
  `node console-pictures.cjs <dir> <out dir>`, which serves the build at
  `/admin/` and answers its API calls with made-up flyers, then saves the
  Flyers page in English and Icelandic at 1280 px wide, and at 390 px with
  placing mode on, opened by a scan of flyer 037. Turned into WebP at
  quality 88 with Pillow.

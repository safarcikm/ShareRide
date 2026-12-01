# How these pictures were made

- `1-flyer-001.webp`: `marketing/numbered-flyer/preview-a5-001.png`, the
  flyer's own preview (see that folder's README), made smaller as WebP.
- `2-console-flyers.webp` and `3-console-flyers-is.webp`: build the console
  (`pnpm --filter @shareride/admin exec vite build --outDir <dir>`), then
  `node console-pictures.cjs <dir> <out dir>`, which serves the build at
  `/admin/` and answers its API calls with made-up flyers, then saves the
  Flyers page in English and Icelandic at 1280 px wide. Turned into WebP at
  quality 88 with Pillow.

#!/bin/sh
# Draw the numbered A5 flyer. Usage: sh build.sh <python with segno+pikepdf> <build dir> <out dir> [first] [last] [light|dark|dark-day]
# Every copy gets its own QR code, https://puffinride.is/?f=<nnn>, and its number small in the footer's corner.
# Needs Node.js with Playwright and Ghostscript (CMYK); reuses the launch ads' drawing parts and fonts.
set -e
PY=$1; B=$2; OUT=$3; FIRST=${4:-1}; LAST=${5:-100}; LOOK=${6:-light}
HERE=$(dirname "$0"); PARTS="$HERE/../../launch-ads/src"
N=$(printf '%03d-%03d' "$FIRST" "$LAST")
if [ "$LOOK" = light ]; then NAME=puffinride-flyer-a5; else NAME=puffinride-flyer-a5-$LOOK; fi
mkdir -p "$OUT" "$B"
cp -r "$PARTS/fonts" "$B/"
$PY "$HERE/flyer.py" "$B" "$FIRST" "$LAST" "$LOOK"
node "$PARTS/pdf.cjs" "$B/flyer/flyer-a5-bleed.html" "$B/flyer/a5-raw.pdf"
$PY "$PARTS/finish_pdf.py" "$B/flyer/a5-raw.pdf" "$OUT/$NAME-$N-print-cmyk.pdf" --cmyk --black-k
$PY "$PARTS/finish_pdf.py" "$B/flyer/a5-raw.pdf" "$B/flyer/a5-rgb.pdf"
$PY "$HERE/two_up.py" "$B/flyer/a5-rgb.pdf" "$OUT/$NAME-$N-two-per-a4-home.pdf"
pdftoppm -r 150 -png -f 1 -l 1 -singlefile "$OUT/$NAME-$N-print-cmyk.pdf" "$OUT/preview-${NAME#puffinride-flyer-}-$(printf '%03d' "$FIRST")"

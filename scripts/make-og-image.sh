#!/usr/bin/env bash
#
# Renders public/og-image.jpg — the 1200x630 card social platforms show when
# someone shares the site. It is generated rather than hand-designed so the
# palette and type stay in step with the landing page (src/pages/landing3d).
#
# Fonts come from assets-src/fonts (Google Fonts, OFL) and are build-time only:
# nothing here is served to browsers.
#
# Usage: scripts/make-og-image.sh
set -euo pipefail
cd "$(dirname "$0")/.."

DISPLAY_FONT=assets-src/fonts/Syne-ExtraBold.ttf
SERIF_FONT=assets-src/fonts/InstrumentSerif-Italic.ttf
MONO_FONT=assets-src/fonts/JetBrainsMono-Bold.ttf
LOGO=public/KB_ai_health_logo_with_plus-removebg-preview.png
OUT=public/og-image.jpg

PAPER='#f3f0e8'
INK='#121316'
GREEN='#00b67a'
MINT='#c9f2d5'
SERIF_INK='#383d3b'
LABEL_GREEN='#087b59'

command -v magick >/dev/null || {
  echo "ImageMagick (magick) is required; it is a system package, not an npm dependency." >&2
  exit 1
}

for f in "$DISPLAY_FONT" "$SERIF_FONT" "$MONO_FONT" "$LOGO"; do
  [ -f "$f" ] || { echo "missing asset: $f" >&2; exit 1; }
done

# Width of a rendered string, so the two-colour headline line can be split
# without hardcoding a magic offset.
text_width() {
  magick -background none -font "$1" -pointsize "$2" -kerning "$3" label:"$4" -format '%w' info:
}

LINE1="YOU SHOULDN'T NEED"
LINE2_INK='A'
LINE2_GREEN='MEDICAL DEGREE'
MARGIN=72
MAX_WIDTH=$(( 1200 - 2 * MARGIN ))

# Largest size at which the longest headline line still clears the margins, so
# editing the copy above can never push the type off the card.
fit_size() {
  local size=104 width
  while [ "$size" -gt 24 ]; do
    width=$(text_width "$DISPLAY_FONT" "$size" -6 "$1")
    [ "$width" -le "$MAX_WIDTH" ] && break
    size=$(( size - 2 ))
  done
  echo "$size"
}

SIZE_1=$(fit_size "$LINE1")
SIZE_2=$(fit_size "$LINE2_INK $LINE2_GREEN")
HEADLINE_SIZE=$(( SIZE_1 < SIZE_2 ? SIZE_1 : SIZE_2 ))

A_WIDTH=$(text_width "$DISPLAY_FONT" "$HEADLINE_SIZE" -6 "$LINE2_INK")
PAIR_WIDTH=$(text_width "$DISPLAY_FONT" "$HEADLINE_SIZE" -6 "$LINE2_INK $LINE2_INK")
SPACE_WIDTH=$(( PAIR_WIDTH - 2 * A_WIDTH ))
GREEN_X=$(( MARGIN + A_WIDTH + SPACE_WIDTH ))

# Baselines, derived from the chosen size so the block stays optically even.
LINE1_Y=344
LINE2_Y=$(( LINE1_Y + HEADLINE_SIZE ))
SERIF_SIZE=$(( HEADLINE_SIZE * 5 / 8 ))
SERIF_Y=$(( LINE2_Y + SERIF_SIZE + 26 ))

magick -size 1200x630 xc:"$PAPER" \
  \( -size 1200x630 xc:none -fill "$MINT" -draw 'ellipse 1010,250 340,260 0,360' -blur 0x70 \) -composite \
  \( "$LOGO" -resize 62x62 \) -geometry +72+52 -composite \
  -fill "$INK" -draw 'rectangle 0,556 1200,630' \
  -fill "$GREEN" -draw 'rectangle 0,548 1200,556' \
  -font "$DISPLAY_FONT" -kerning -1 -pointsize 34 -fill "$INK" \
  -annotate +150+96 'KRITRIMA BUDDHIMATTA' \
  -font "$MONO_FONT" -kerning 2 -pointsize 17 -fill "$LABEL_GREEN" \
  -annotate +74+250 '// FOR PATIENTS AND THE PEOPLE WHO LOVE THEM' \
  -font "$DISPLAY_FONT" -kerning -6 -pointsize "$HEADLINE_SIZE" -fill "$INK" \
  -annotate +${MARGIN}+${LINE1_Y} "$LINE1" \
  -annotate +${MARGIN}+${LINE2_Y} "$LINE2_INK" \
  -fill "$GREEN" -annotate +${GREEN_X}+${LINE2_Y} "$LINE2_GREEN" \
  -font "$SERIF_FONT" -kerning 0 -pointsize "$SERIF_SIZE" -fill "$SERIF_INK" \
  -annotate +$(( MARGIN + 2 ))+${SERIF_Y} 'to read your own diagnosis.' \
  -font "$MONO_FONT" -kerning 1 -pointsize 18 -fill "$PAPER" \
  -annotate +74+602 'UPLOAD A REPORT   PLAIN-LANGUAGE ANSWERS   INDIAN LANGUAGES' \
  -gravity NorthEast -fill "$GREEN" -annotate +72+602 'base-44-kb.replit.app' \
  -gravity NorthWest \
  -quality 88 -strip "$OUT"

magick "$OUT" -format 'wrote %f — %wx%h, %b\n' info:

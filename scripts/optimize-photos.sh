#!/usr/bin/env bash
# Regenerates the served image derivatives from the full-resolution originals.
#
# The originals live in assets-src/ and are deliberately NOT in public/: they
# range from 900 KB to 12 MB each (one is 5251×7876) and were previously sent
# to every visitor of the public landing page. Only the derivatives below are
# served.
#
# Run from the project root after adding or replacing an original:
#   bash scripts/optimize-photos.sh
set -euo pipefail

cd "$(dirname "$0")/.."

# Full-bleed slideshow photos (src/components/PhotoSlideshow.tsx).
#   -sm       phones, via a max-width:768px <source>
#   -lg       everything else
#   -fallback JPEG for browsers without WebP
for src in assets-src/photos/photo*.jpg; do
  name="$(basename "$src" .jpg)"
  magick "$src" -auto-orient -strip -resize '1600x2133>' -quality 64 -define webp:method=6 "public/photos/${name}-lg.webp"
  magick "$src" -auto-orient -strip -resize '960x1280>'  -quality 62 -define webp:method=6 "public/photos/${name}-sm.webp"
  magick "$src" -auto-orient -strip -resize '1280x1707>' -quality 72 -sampling-factor 4:2:0 -interlace Plane "public/photos/${name}-fallback.jpg"
done

# Corner pattern on the legacy landing page, rendered in a 384px square box.
# Centre-cropped to a square here so the served file matches what object-cover
# would show anyway. The PNG keeps the alpha channel for the WebP fallback.
magick assets-src/bg-pattern.png -strip -resize '768x768^' -gravity center -extent 768x768 -quality 76 -define webp:method=6 public/bg-pattern-768.webp
magick assets-src/bg-pattern.png -strip -resize '384x384^' -gravity center -extent 384x384 -quality 76 -define webp:method=6 public/bg-pattern-384.webp
magick assets-src/bg-pattern.png -strip -resize '384x384^' -gravity center -extent 384x384 -colors 128 -define png:compression-level=9 public/bg-pattern-384.png

echo "Derivatives written to public/photos and public/:"
du -ch public/photos/*.webp public/photos/*-fallback.jpg public/bg-pattern-*.* | tail -1

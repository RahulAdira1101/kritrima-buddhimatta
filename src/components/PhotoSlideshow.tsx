import { useState, useEffect } from 'react';

const PHOTO_COUNT = 7;

/**
 * Each photo ships as three derivatives generated from the originals in
 * assets-src/photos (see scripts/optimize-photos.sh): a WebP for phones, a
 * WebP for everything else, and a JPEG fallback for browsers without WebP.
 * The originals are 900 KB–12 MB each and are no longer served.
 */
function sources(index: number) {
  const base = `/photos/photo${index + 1}`;
  return {
    small: `${base}-sm.webp`,
    large: `${base}-lg.webp`,
    fallback: `${base}-fallback.jpg`,
  };
}

const INTERVAL_MS = 5500;
const FADE_MS = 1000;

// Brand fallback colour shown while the first photo loads or if all photos fail
const FALLBACK_BG = '#E2E6EE';

/** Returns the index of the next photo that has not failed, or null if all have failed. */
function getNextIndex(from: number, failedSet: Set<number>): number | null {
  for (let i = 1; i <= PHOTO_COUNT; i++) {
    const idx = (from + i) % PHOTO_COUNT;
    if (!failedSet.has(idx)) return idx;
  }
  return null;
}

/**
 * One full-bleed slide. Rendered as a real <picture> rather than a CSS
 * background so the browser can pick the right derivative for the viewport,
 * and so a broken file reports itself through onError instead of needing a
 * second, hidden copy of every photo in the DOM.
 */
function Slide({
  index,
  visible,
  eager,
  kenBurns,
  onLoad,
  onError,
}: {
  index: number;
  visible: boolean;
  eager: boolean;
  kenBurns: boolean;
  onLoad: () => void;
  onError: () => void;
}) {
  const { small, large, fallback } = sources(index);
  return (
    <picture>
      <source media="(max-width: 768px)" type="image/webp" srcSet={small} />
      <source type="image/webp" srcSet={large} />
      <img
        src={fallback}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        loading="eager"
        // Lowercase on purpose: React 18 has no camelCase fetchPriority prop
        // and warns about it, while an all-lowercase unknown attribute is
        // passed straight through to the DOM.
        {...{ fetchpriority: eager ? 'high' : 'low' }}
         onLoad={onLoad}
        onError={onError}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
          opacity: visible ? 1 : 0,
          transition: `opacity ${FADE_MS}ms ease-in-out`,
          animation: kenBurns ? 'kenBurns 6.5s ease-in-out forwards' : undefined,
        }}
      />
    </picture>
  );
}

export default function PhotoSlideshow() {
  const [current, setCurrent] = useState(0);
  // 'hold' = showing the current slide, 'fade' = cross-fading to the next one.
  const [phase, setPhase] = useState<'hold' | 'fade'>('hold');
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [loaded, setLoaded] = useState<Set<number>>(new Set());
  const transitioning = phase === 'fade';

  // Don't request the next slide until the current image has loaded. A hidden
  // image cannot use loading="lazy" reliably, but mounting it only after the
  // first load keeps its download off the initial image's critical path.
  const upcoming = getNextIndex(current, failed);

  // If the current photo failed, immediately skip to the next usable one
  useEffect(() => {
    if (!failed.has(current)) return;
    const n = getNextIndex(current, failed);
    if (n !== null && n !== current) {
      setCurrent(n);
      setPhase('hold');
    }
  }, [failed, current]);

  // One timer at a time, always tied to the phase and target that are true
  // right now. Because `upcoming` is a dependency, a photo that fails mid-fade
  // cancels the pending promotion instead of leaving a stale callback to
  // promote a broken slide — and unmounting (e.g. leaving reset-password
  // during a fade) clears it rather than setting state on a dead component.
  useEffect(() => {
    if (!loaded.has(current)) return;
    if (upcoming === null || upcoming === current) {
      // Nothing left to advance to; stay on the current slide.
      if (phase === 'fade') setPhase('hold');
      return;
    }
    if (phase === 'hold') {
      // Wait for the next image too; a slow connection must not cross-fade
      // into a blank slide.
      if (!loaded.has(upcoming)) return;
      const id = setTimeout(() => setPhase('fade'), INTERVAL_MS);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => {
      setCurrent(upcoming);
      setPhase('hold');
    }, FADE_MS);
    return () => clearTimeout(id);
  }, [current, upcoming, phase, loaded]);

  const markLoaded = (index: number) => {
    setLoaded(prev => {
      if (prev.has(index)) return prev;
      const updated = new Set(prev);
      updated.add(index);
      return updated;
    });
  };

  const markFailed = (index: number) => {
    setFailed(prev => {
      if (prev.has(index)) return prev;
      const updated = new Set(prev);
      updated.add(index);
      return updated;
    });
  };

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden"
      style={{ zIndex: 0, backgroundColor: FALLBACK_BG }}
    >
      {!failed.has(current) && (
        <Slide
          key={`cur-${current}`}
          index={current}
          visible={!transitioning}
          eager
          kenBurns
          onLoad={() => markLoaded(current)}
          onError={() => markFailed(current)}
        />
      )}
      {loaded.has(current) && upcoming !== null && upcoming !== current && (
        <Slide
          key={`next-${upcoming}`}
          index={upcoming}
          visible={transitioning}
          eager={false}
          kenBurns={false}
          onLoad={() => markLoaded(upcoming)}
          onError={() => markFailed(upcoming)}
        />
      )}
    </div>
  );
}

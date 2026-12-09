import { useEffect } from 'react';
import './landing3d/landing3d.css';

/**
 * Rendered for any path the client router does not recognise. The server
 * already returns a real 404 status for these URLs (see server/index.ts);
 * this is the matching visible state, so a mistyped URL no longer looks like
 * a working page to either a visitor or a crawler.
 */
export default function NotFound() {
  useEffect(() => {
    document.title = 'Page not found — Kritrima Buddhimattā';
  }, []);

  return (
    <main className="l3d l3d-notfound">
      <div className="l3d-container">
        <p className="l3d-section-label">// 404</p>
        <h1 className="l3d-section-headline">
          That page isn&apos;t here.
        </h1>
        <p className="l3d-narrative">
          The address you followed doesn&apos;t match anything on this site — it may have been
          mistyped, or it may have pointed at something we have since removed.
        </p>
        <a className="l3d-btn-primary l3d-notfound-home" href="/">
          Go to the home page
        </a>
      </div>
    </main>
  );
}

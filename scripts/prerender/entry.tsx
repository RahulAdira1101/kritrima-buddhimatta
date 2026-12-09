/**
 * SSR entry point for the public landing page.
 *
 * Built by `npm run build:prerender` (vite build --ssr) and consumed by
 * ./run.mjs, which injects the returned markup into dist/index.landing.html.
 * Nothing here runs at request time — this is a build step, so the production
 * server stays a plain static/file server.
 *
 * Landing3D is safe to render on the server: every browser API it touches
 * (AudioContext, IntersectionObserver, WebGL via ThreeHeroBackground) lives
 * inside effects, which React never runs during renderToStaticMarkup.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import Landing3D from '../../src/pages/Landing3D';
import PrivacyCenter from '../../src/pages/PrivacyCenter';
import { PrivacyLinks } from '../../src/privacy/PrivacyControls';
import type { AnalysisResults } from '../../src/components/LandingPage';

const noopAnalysis = (_results: AnalysisResults, _user: unknown) => {};
const noopSignIn = async () => ({ success: false });

export function renderLandingHtml(): string {
  return renderToStaticMarkup(
    <Landing3D
      onAnalysisComplete={noopAnalysis as never}
      isReturningUser={false}
      onSignIn={noopSignIn}
    />,
  );
}

export function renderPrivacyHtml(path: string): string {
  return renderToStaticMarkup(<PrivacyCenter path={path} />);
}

export function renderPrivacyLinks(): string {
  return renderToStaticMarkup(<PrivacyLinks />);
}

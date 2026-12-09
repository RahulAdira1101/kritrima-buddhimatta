/**
 * Writes dist/index.landing.html: the built client shell with the landing
 * page's real markup already inside it.
 *
 * Why a second file instead of editing dist/index.html: the shell is shared by
 * every client route, so baking landing content into it would flash the
 * landing page on /reset-password and friends. The server picks the landing
 * shell only for the landing routes (see server/index.ts).
 *
 * The injected block is removed by Landing3D before its first paint, so the
 * user never sees both copies; a crawler that does not run JS keeps it.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SITE_URL = 'https://base-44-kb.replit.app';
const projectRoot = process.cwd();
const distDir = path.join(projectRoot, 'dist');
const shellPath = path.join(projectRoot, 'dist', 'index.html');
const outPath = path.join(projectRoot, 'dist', 'index.landing.html');
const bundlePath = path.join(projectRoot, 'dist-ssr', 'entry.js');

const { renderLandingHtml } = await import(pathToFileURL(bundlePath).href);
const markup = renderLandingHtml();
if (!markup || markup.length < 2000) {
  throw new Error(`[prerender] Landing markup looks empty (${markup.length} chars) — refusing to write a hollow shell.`);
}

const shell = await readFile(shellPath, 'utf8');

/**
 * The landing page is a lazy chunk, so its stylesheet is only discovered once
 * that chunk executes. The prerendered markup would paint unstyled until then.
 * Link the chunk's CSS up front, and preload its JS so the interactive version
 * is not waiting on a second round trip.
 */
async function landingAssetTags() {
  const manifest = JSON.parse(await readFile(path.join(projectRoot, 'dist', '.vite', 'manifest.json'), 'utf8'));
  const entry = manifest['src/pages/Landing3D.tsx'];
  if (!entry) throw new Error('[prerender] src/pages/Landing3D.tsx is missing from the build manifest.');

  const css = new Set(entry.css ?? []);
  for (const key of entry.imports ?? []) {
    for (const file of manifest[key]?.css ?? []) css.add(file);
  }
  if (css.size === 0) throw new Error('[prerender] The landing chunk reported no CSS — the prerendered page would render unstyled.');

  const tags = [...css].map((file) => `    <link rel="stylesheet" href="/${file}" />`);
  tags.push(`    <link rel="modulepreload" href="/${entry.file}" />`);
  return tags.join('\n');
}

/**
 * The landing page is the one indexable public URL, so this document — and
 * only this document — declares it. /welcome and /experience redirect here
 * (server/index.ts), and index.html deliberately ships the rest of the social
 * metadata without a URL so the app routes that share the shell do not claim
 * to be the landing page.
 */
const canonicalTags = [
  `    <link rel="canonical" href="${SITE_URL}/" />`,
  `    <meta property="og:url" content="${SITE_URL}/" />`,
].join('\n');

const head = `${await landingAssetTags()}\n${canonicalTags}\n  </head>`;
const withCanonical = shell.replace('</head>', head);
if (withCanonical === shell) throw new Error('[prerender] Could not find </head> in dist/index.html.');

const rootPattern = /<div id="root">\s*<\/div>/;
if (!rootPattern.test(withCanonical)) {
  throw new Error('[prerender] Could not find an empty <div id="root"></div> in dist/index.html.');
}
const withContent = withCanonical.replace(
  rootPattern,
  `<div id="root"></div>\n    <div id="prerendered-landing">${markup}</div>`,
);

const { renderPrivacyHtml, renderPrivacyLinks } = await import(pathToFileURL(path.join(projectRoot, 'dist-ssr', 'entry.js')).href);
await writeFile(outPath, withContent.replace('</body>', `<footer>${renderPrivacyLinks()}</footer></body>`), 'utf8');
// PrivacyCenter is eagerly imported by App, so the shell includes its CSS.
const privacyCss = [];
for (const route of ['/privacy', '/cookie-policy', '/data-rights', '/grievance-officer', '/children-policy']) {
  const staticPage = shell
    .replace('</head>', `${[...new Set(privacyCss)].map(file => `<link rel="stylesheet" href="/${file}">`).join('')}\n</head>`)
    .replace(rootPattern, `<div id="root"></div><div id="prerendered-privacy">${renderPrivacyHtml(route)}</div>`);
  await writeFile(path.join(distDir, `index.${route.slice(1)}.html`), staticPage, 'utf8');
}
console.log(`[prerender] Wrote ${path.relative(projectRoot, outPath)} (${Math.round(withContent.length / 1024)} kB, ${Math.round(markup.length / 1024)} kB of landing markup).`);

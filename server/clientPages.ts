import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";

/**
 * Production-only page serving, kept separate from API/database startup so
 * the actual crawler responses can be tested without patient data or AI calls.
 */
export function configureClientPages(app: express.Express, distPath: string) {
  const appShell = path.join(distPath, "index.html");
  const landingShell = path.join(distPath, "index.landing.html");
  if (!existsSync(landingShell)) {
    throw new Error("[static] dist/index.landing.html is missing. Run the full build (npm run build) before starting production.");
  }

  // Internal templates must not create extra indexable landing URLs.
  const privacyRoutes = new Set(["/privacy", "/cookie-policy", "/data-rights", "/grievance-officer", "/children-policy"]);
  const internalTemplates = new Set(["/index.html", "/index.landing.html", ...[...privacyRoutes].map(p => `/index.${p.slice(1)}.html`)]);
  app.use((req, res, next) => {
    if (internalTemplates.has(req.path.replace(/\/+$/, "") || "/")) {
      res.status(404).sendFile(appShell);
      return;
    }
    next();
  });
  // Never let the static middleware answer "/" with the shared app shell.
  app.use(express.static(distPath, { index: false }));

  // Keep this allowlist and normalization aligned with src/App.tsx.
  const canonicalLanding = "/";
  const landingAliases = new Set(["/welcome", "/experience"]);
  const appRoutes = new Set(["/classic", "/reset-password", "/admin/jargon-gaps"]);

  const serveClientRoute: express.RequestHandler = (req, res) => {
    const pathname = req.path.length > 1 ? req.path.replace(/\/+$/, "") || "/" : req.path;
    const query = req.originalUrl.slice(req.path.length);

    // One permanent hop, including trailing-slash aliases; retain query strings.
    if (landingAliases.has(pathname)) {
      res.redirect(301, canonicalLanding + query);
      return;
    }
    if (pathname !== req.path && (appRoutes.has(pathname) || privacyRoutes.has(pathname))) {
      res.redirect(301, pathname + query);
      return;
    }
    if (pathname === canonicalLanding) {
      res.sendFile(landingShell);
      return;
    }
    if (privacyRoutes.has(pathname)) {
      res.sendFile(path.join(distPath, `index.${pathname.slice(1)}.html`));
      return;
    }
    if (appRoutes.has(pathname)) {
      res.sendFile(appShell);
      return;
    }
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.status(404).sendFile(appShell);
  };

  // Express 5's named wildcard does not match "/", so register it separately.
  app.get("/", serveClientRoute);
  app.get("/*splat", serveClientRoute);
}

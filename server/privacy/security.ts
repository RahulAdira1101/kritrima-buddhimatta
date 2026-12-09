import type { RequestHandler } from "express";

/** Same-origin cookie API. Reject cross-site mutations, including multipart
 * uploads, before any file is written. Missing Origin is allowed for non-browser
 * clients; browsers' Sec-Fetch-Site remains an independent check. */
export const protectApi: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Pragma", "no-cache");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    let foreign = false;
    try {
      foreign = !!origin && new URL(origin).host !== req.get("host");
    } catch { foreign = true; }
    if (foreign || req.get("sec-fetch-site") === "cross-site") {
      res.status(403).json({ error: "Cross-site requests are not permitted." });
      return;
    }
  }
  next();
};

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Existing voice Q&A intentionally requests the user's microphone.
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), payment=()");
  // Inline styles are used throughout the existing React/PDF UI. Do not
  // silently enable unsafe-eval in production; OCR workers need wasm only.
  const dev = process.env.NODE_ENV !== "production";
  res.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ""} https://cdn.jsdelivr.net https://unpkg.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    `connect-src 'self' https://cdn.jsdelivr.net https://unpkg.com https://tessdata.projectnaptha.com https://fonts.googleapis.com https://fonts.gstatic.com${dev ? " ws: wss:" : ""}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // Replit preview embeds the app; X-Frame-Options DENY would break it.
    "frame-ancestors 'self' https://replit.com https://*.replit.com",
  ].join("; "));
  if (!dev) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
};

import type { RequestHandler } from "express";
import { pool } from "../db.js";

export async function recordRetentionActivity(userId: number, force = false) {
  await pool.query(`UPDATE users SET last_active_at=now(),retention_warning_at=NULL,
    retention_warning_delivery=NULL WHERE id=$1 AND
    ($2 OR last_active_at < now()-interval '1 hour' OR retention_warning_delivery IS NOT NULL OR retention_warning_at IS NOT NULL)`,
    [userId, force]);
}

/** Do not let background polling keep an abandoned account alive. Login,
 * authenticated mutations, and opening saved reports count as account use. */
export const retentionActivity: RequestHandler = async (req, _res, next) => {
  const meaningful = !["GET", "HEAD", "OPTIONS"].includes(req.method) || req.path === "/reports";
  try {
    if (req.session.userId && meaningful && !req.path.startsWith("/privacy/admin")) {
      await recordRetentionActivity(req.session.userId);
    }
    next();
  } catch (e) { next(e); }
};

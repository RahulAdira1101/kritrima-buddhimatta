/** Read-only aggregate preview. Never prints filenames or patient details,
 * never sends email, and intentionally has no --apply mode. */
import { pool } from "../server/db.js";
import { temporaryRetention } from "../server/privacy/retention.js";
import { historicalRetentionPreview } from "../server/privacy/historicalPreview.js";
import { inactivityWarningPreview } from "../server/privacy/inactivityWarnings.js";

try {
  if (process.argv.length > 2) throw new Error("This command takes no arguments and is preview-only.");
  console.log(JSON.stringify({
    environment: "current configured database and local uploads; NOT a production preview",
    temporary: await temporaryRetention(false),
    historical: await historicalRetentionPreview(),
    inactivity: await inactivityWarningPreview(),
    changesMade: false,
  }, null, 2));
} finally { await pool.end(); }

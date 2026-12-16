// backend/lib/retention.js
// Deletes uploaded quote files older than QUOTE_FILE_RETENTION_DAYS (default 90)
// unless the quote has "Preserve files" ticked in the admin.
// The database row is kept (marked deleted) so the admin still shows what was sent.
import fs from "fs";
import path from "path";
import { pool } from "./db.js";
import { QUOTE_UPLOAD_DIR, QUOTE_FILE_RETENTION_DAYS } from "./paths.js";

let lastRun = 0;

export async function purgeOldQuoteFiles({ force = false } = {}) {
  // cPanel may put the app to sleep, so this also runs on admin page loads —
  // but at most once an hour.
  if (!force && Date.now() - lastRun < 60 * 60 * 1000) return 0;
  lastRun = Date.now();

  const [rows] = await pool.query(
    `SELECT f.id, f.stored_name FROM quote_files f
     JOIN quotes q ON q.id = f.quote_id
     WHERE f.deleted_at IS NULL
       AND q.preserve_files = 0
       AND f.uploaded_at < (NOW() - INTERVAL ? DAY)`,
    [QUOTE_FILE_RETENTION_DAYS]
  );

  for (const f of rows) {
    try {
      fs.unlinkSync(path.join(QUOTE_UPLOAD_DIR, f.stored_name));
    } catch (e) {
      if (e.code !== "ENOENT") {
        console.warn(`[retention] Could not delete ${f.stored_name}: ${e.message}`);
        continue;
      }
    }
    await pool.execute("UPDATE quote_files SET deleted_at = NOW() WHERE id = ?", [f.id]);
  }
  if (rows.length) console.log(`[retention] Deleted ${rows.length} quote file(s) older than ${QUOTE_FILE_RETENTION_DAYS} days`);
  return rows.length;
}

export function startRetentionJob() {
  const run = () => purgeOldQuoteFiles({ force: true }).catch((e) => console.warn("[retention]", e.message));
  run();
  setInterval(run, 12 * 60 * 60 * 1000).unref();
}

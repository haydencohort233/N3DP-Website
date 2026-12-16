// backend/lib/paths.js
import fs from "fs";
import path from "path";

export const QUOTE_UPLOAD_DIR =
  process.env.QUOTE_UPLOAD_DIR || path.join(process.cwd(), "uploads", "quotes");

export const PRODUCT_MEDIA_DIR =
  process.env.PRODUCT_MEDIA_DIR || path.join(process.cwd(), "uploads", "products");

fs.mkdirSync(QUOTE_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(PRODUCT_MEDIA_DIR, { recursive: true });

// How long quote files are kept unless "Preserve files" is ticked in the admin
export const QUOTE_FILE_RETENTION_DAYS = Number(process.env.QUOTE_FILE_RETENTION_DAYS || 90);

// Public site URL (for Stripe return links and product images)
export const SITE_URL = (process.env.SITE_URL || "https://nashville3dprints.com").replace(/\/+$/, "");

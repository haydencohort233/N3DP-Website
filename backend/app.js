// backend/app.js — Nashville3DPrints API (runs on cPanel Node.js)
//
// Routes
//   /api/quotes/...        public quote form + file uploads   (routes/quotes.js)
//   /api/products          public product list                (routes/shop.js)
//   /api/printroulette/... random model picker for /printroulette (routes/printroulette.js)
//   /api/checkout          cart -> Stripe Checkout            (routes/shop.js)
//   /api/stripe/webhook    Stripe payment confirmations       (routes/shop.js)
//   /api/media/products/*  product photos uploaded in admin
//   /api/admin/...         admin (password protected)         (routes/admin.js)
//
// Environment variables: see backend/.env.example
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import multer from "multer";
import helmet from "helmet";

dotenv.config();

const { pool } = await import("./lib/db.js");
const { migrate } = await import("./lib/migrate.js");
const { startRetentionJob } = await import("./lib/retention.js");
const { PRODUCT_MEDIA_DIR } = await import("./lib/paths.js");
const { default: quotesRouter } = await import("./routes/quotes.js");
const { default: shopRouter, stripeWebhook } = await import("./routes/shop.js");
const { default: adminRouter } = await import("./routes/admin.js");
const { default: printrouletteRouter } = await import("./routes/printroulette.js");

const app = express();

// cPanel/Passenger sits behind Apache/LiteSpeed, which adds X-Forwarded-For.
app.set("trust proxy", 1);

// Security headers. CORP is relaxed because product photos are loaded by the site.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

// Only the real site (and local dev) may call the API from a browser.
const CORS_ORIGINS = (process.env.CORS_ORIGINS ||
  "https://nashville3dprints.com,https://www.nashville3dprints.com,http://localhost:5173,http://localhost:3000")
  .split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: CORS_ORIGINS, credentials: false }));

// Stripe needs the raw body to verify signatures — must come BEFORE express.json()
app.post("/api/stripe/webhook", express.raw({ type: "application/json", limit: "1mb" }), stripeWebhook);

app.use(express.json({ limit: "2mb" }));

// Health checks
app.get("/api/health", (req, res) => res.json({ ok: true }));
app.get("/api/db-health", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT 1 AS ok");
    res.json({ ok: true, db: rows?.[0]?.ok === 1 });
  } catch {
    res.status(500).json({ ok: false, error: "DB query failed" });
  }
});

app.use("/api/quotes", quotesRouter);
app.use("/api/printroulette", printrouletteRouter);
app.use("/api/admin", adminRouter);
app.use("/api", shopRouter);
app.use("/api/media/products", express.static(PRODUCT_MEDIA_DIR, { maxAge: "30d", immutable: true, fallthrough: false }));

app.use("/api", (req, res) => res.status(404).json({ ok: false, error: "Not found" }));

// Error handler (multer limits, bad JSON, etc.)
app.use((err, req, res, next) => {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    const map = {
      LIMIT_FILE_SIZE: "File too large (max 25MB).",
      LIMIT_FILE_COUNT: "Too many files (max 5).",
      LIMIT_UNEXPECTED_FILE: "Unexpected file field.",
    };
    return res.status(400).json({ ok: false, error: map[err.code] || err.message || "Upload error." });
  }
  if (typeof err.message === "string" && err.message.startsWith("File type not allowed")) {
    return res.status(400).json({ ok: false, error: err.message });
  }
  if (err.status === 404) return res.status(404).json({ ok: false, error: "Not found" });
  if (err.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "Invalid JSON" });
  console.error("Unhandled error:", err);
  return res.status(500).json({ ok: false, error: "Server error." });
});

try {
  await migrate();
  startRetentionJob();
} catch (e) {
  console.error("[startup] Database setup failed — API will still start:", e.message);
}

// cPanel provides PORT. Bind 0.0.0.0.
const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`API running on port ${PORT}`);
});

// backend/routes/admin.js — everything behind the admin login
import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { pool, parseJson } from "../lib/db.js";
import {
  rateLimit, checkAdminPassword, adminConfigured, makeAdminToken, requireAdmin,
} from "../lib/security.js";
import { rowToProduct, getSettings } from "../lib/shop.js";
import { purgeOldQuoteFiles } from "../lib/retention.js";
import { setOrderStatus } from "../lib/stock.js";
import { sendEmail, mailConfigured, mailFrom } from "../lib/mailer.js";
import { QUOTE_UPLOAD_DIR, PRODUCT_MEDIA_DIR, QUOTE_FILE_RETENTION_DAYS } from "../lib/paths.js";

const router = express.Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: "Too many login attempts. Try again in 15 minutes." });

const QUOTE_STATUSES = ["new", "contacted", "quoted", "in_progress", "completed", "declined", "spam"];
const ORDER_STATUSES = ["pending", "paid", "shipped", "cancelled", "expired"];

const asyncRoute = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(`[admin] ${req.method} ${req.path}:`, e.message);
    res.status(500).json({ ok: false, error: "Something went wrong." });
  });

// ---- Login ----
router.post("/login", loginLimiter, (req, res) => {
  if (!adminConfigured()) {
    return res.status(503).json({ ok: false, error: "Admin isn't set up yet: add ADMIN_PASSWORD_HASH to the backend environment." });
  }
  if (!checkAdminPassword(req.body?.password)) {
    return res.status(401).json({ ok: false, error: "Wrong password." });
  }
  res.json({ ok: true, token: makeAdminToken() });
});

router.use(requireAdmin);

// ---- Dashboard counts ----
router.get("/summary", asyncRoute(async (req, res) => {
  purgeOldQuoteFiles().catch(() => {});
  const [[q]] = await pool.query("SELECT COUNT(*) AS n FROM quotes WHERE status = 'new'");
  const [[o]] = await pool.query("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'");
  const [[lowStock]] = await pool.query("SELECT COUNT(*) AS n FROM products WHERE active = 1 AND stock IS NOT NULL AND stock <= 2");
  res.json({ ok: true, newQuotes: Number(q.n), ordersToShip: Number(o.n), lowStock: Number(lowStock.n) });
}));

// ---- Quotes ----
router.get("/quotes", asyncRoute(async (req, res) => {
  purgeOldQuoteFiles().catch(() => {});
  const status = String(req.query.status || "");
  const search = String(req.query.q || "").trim();
  const where = [];
  const params = [];
  if (status === "open") where.push("q.status NOT IN ('completed','declined','spam')");
  else if (QUOTE_STATUSES.includes(status)) { where.push("q.status = ?"); params.push(status); }
  if (search) {
    where.push("(q.name LIKE ? OR q.email LIKE ? OR q.message LIKE ? OR q.ref_name LIKE ? OR q.id = ?)");
    const like = `%${search}%`;
    params.push(like, like, like, like, Number(search) || 0);
  }
  const [rows] = await pool.query(
    `SELECT q.id, q.name, q.email, q.status, q.ref_name, q.created_at, q.preserve_files,
            LEFT(q.message, 160) AS preview,
            (SELECT COUNT(*) FROM quote_files f WHERE f.quote_id = q.id AND f.deleted_at IS NULL) AS file_count
     FROM quotes q ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY q.id DESC LIMIT 200`,
    params
  );
  res.json({ ok: true, quotes: rows, statuses: QUOTE_STATUSES });
}));

router.get("/quotes/:id", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const [[quote]] = await pool.query("SELECT * FROM quotes WHERE id = ?", [id]);
  if (!quote) return res.status(404).json({ ok: false, error: "Quote not found" });
  const [files] = await pool.query(
    `SELECT id, original_name, mime_type, size_bytes, uploaded_at, deleted_at,
            (uploaded_at + INTERVAL ? DAY) AS delete_after
     FROM quote_files WHERE quote_id = ? ORDER BY id`,
    [QUOTE_FILE_RETENTION_DAYS, id]
  );
  const [emails] = await pool.query(
    "SELECT id, kind, to_email, subject, ok, error, created_at FROM email_log WHERE quote_id = ? ORDER BY id DESC",
    [id]
  );
  res.json({ ok: true, quote, files, emails, retentionDays: QUOTE_FILE_RETENTION_DAYS, statuses: QUOTE_STATUSES });
}));

router.patch("/quotes/:id", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const sets = [];
  const params = [];
  const b = req.body || {};
  if (b.status !== undefined) {
    if (!QUOTE_STATUSES.includes(b.status)) return res.status(400).json({ ok: false, error: "Invalid status" });
    sets.push("status = ?"); params.push(b.status);
  }
  if (b.admin_notes !== undefined) { sets.push("admin_notes = ?"); params.push(String(b.admin_notes).slice(0, 10000)); }
  if (b.preserve_files !== undefined) { sets.push("preserve_files = ?"); params.push(b.preserve_files ? 1 : 0); }
  if (!sets.length) return res.status(400).json({ ok: false, error: "Nothing to update" });
  params.push(id);
  await pool.execute(`UPDATE quotes SET ${sets.join(", ")} WHERE id = ?`, params);
  res.json({ ok: true });
}));

// ---- Email ----
router.get("/email/status", (req, res) => {
  res.json({ ok: true, configured: mailConfigured(), from: mailFrom() });
});

// Send a reply to the customer, then log it in the notes and move the status along
router.post("/quotes/:id/email", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  const [[quote]] = await pool.query("SELECT id, email, status, admin_notes FROM quotes WHERE id = ?", [id]);
  if (!quote) return res.status(404).json({ ok: false, error: "Quote not found" });
  if (!String(b.subject || "").trim() || !String(b.body || "").trim()) {
    return res.status(400).json({ ok: false, error: "Add a subject and a message." });
  }
  if (b.status !== undefined && b.status !== null && !QUOTE_STATUSES.includes(b.status)) {
    return res.status(400).json({ ok: false, error: "Invalid status" });
  }

  const sent = await sendEmail({ to: quote.email, subject: b.subject, text: b.body, kind: `quote_${String(b.kind || "reply").slice(0, 20)}`, quoteId: id });
  if (!sent.ok) return res.status(502).json({ ok: false, error: sent.error });

  const stamp = new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago" });
  const line = `${stamp}: ${String(b.note || `Emailed "${b.subject}"`).slice(0, 300)}`;
  const notes = [String(quote.admin_notes || "").trim(), line].filter(Boolean).join("\n").slice(0, 10000);
  const status = b.status && b.status !== quote.status ? b.status : quote.status;
  await pool.execute("UPDATE quotes SET admin_notes = ?, status = ? WHERE id = ?", [notes, status, id]);
  res.json({ ok: true });
}));

router.post("/orders/:id/email", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  const [[order]] = await pool.query("SELECT id, customer_email FROM orders WHERE id = ?", [id]);
  if (!order?.customer_email) return res.status(404).json({ ok: false, error: "This order has no customer email." });
  const sent = await sendEmail({ to: order.customer_email, subject: b.subject, text: b.body, kind: "order_shipped", orderId: id });
  if (!sent.ok) return res.status(502).json({ ok: false, error: sent.error });
  res.json({ ok: true });
}));

router.delete("/quotes/:id", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const [files] = await pool.query("SELECT stored_name FROM quote_files WHERE quote_id = ?", [id]);
  for (const f of files) {
    try { fs.unlinkSync(path.join(QUOTE_UPLOAD_DIR, f.stored_name)); } catch {}
  }
  await pool.execute("DELETE FROM quote_files WHERE quote_id = ?", [id]);
  await pool.execute("DELETE FROM quotes WHERE id = ?", [id]);
  res.json({ ok: true });
}));

router.get("/quotes/:id/files/:fileId", asyncRoute(async (req, res) => {
  const [[f]] = await pool.query(
    "SELECT original_name, stored_name, deleted_at FROM quote_files WHERE id = ? AND quote_id = ?",
    [Number(req.params.fileId), Number(req.params.id)]
  );
  if (!f) return res.status(404).json({ ok: false, error: "File not found" });
  if (f.deleted_at) return res.status(410).json({ ok: false, error: "This file was automatically deleted." });
  res.download(path.join(QUOTE_UPLOAD_DIR, f.stored_name), f.original_name);
}));

// ---- Products ----
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function productFromBody(b) {
  const price = Number(b.price);
  const stock = b.stock === "" || b.stock == null ? null : Math.max(0, Math.floor(Number(b.stock)));
  const list = (v) => (Array.isArray(v) ? v : String(v || "").split(","))
    .map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
  const photos = (Array.isArray(b.photos) ? b.photos : [])
    .filter((p) => p && typeof p.src === "string" && p.src.startsWith("/"))
    .map((p) => ({ src: p.src.slice(0, 500), label: String(p.label || "").slice(0, 80) }))
    .slice(0, 12);

  const errors = [];
  if (!String(b.title || "").trim()) errors.push("Title is required.");
  if (!Number.isFinite(price) || price < 0.5) errors.push("Price must be at least $0.50.");
  if (stock !== null && !Number.isFinite(stock)) errors.push("Stock must be a number or blank.");
  if (!photos.length) errors.push("Add at least one photo.");

  return {
    errors,
    values: {
      title: String(b.title || "").trim().slice(0, 200),
      description: String(b.description || "").trim().slice(0, 5000),
      price_cents: Math.round(price * 100),
      category: String(b.category || "").trim().slice(0, 80) || null,
      tags: JSON.stringify(list(b.tags)),
      badge: String(b.badge || "").trim().slice(0, 40) || null,
      featured: b.featured ? 1 : 0,
      active: b.active === false ? 0 : 1,
      stock,
      holidays: JSON.stringify(list(b.holidays)),
      photos: JSON.stringify(photos),
      sort_order: Number.isFinite(Number(b.sortOrder)) ? Math.floor(Number(b.sortOrder)) : 0,
    },
  };
}

function deleteUnusedMedia(oldPhotos, newPhotos) {
  const keep = new Set(newPhotos.map((p) => p.src));
  for (const p of oldPhotos) {
    if (keep.has(p.src) || !p.src.startsWith("/api/media/products/")) continue;
    const name = path.basename(p.src);
    for (const f of [name, name.replace(/\.(webp|jpg)$/, "-thumb.$1")]) {
      try { fs.unlinkSync(path.join(PRODUCT_MEDIA_DIR, f)); } catch {}
    }
  }
}

router.get("/products", asyncRoute(async (req, res) => {
  const [rows] = await pool.query("SELECT * FROM products ORDER BY sort_order ASC, created_at DESC");
  res.json({ ok: true, products: rows.map(rowToProduct) });
}));

router.post("/products", asyncRoute(async (req, res) => {
  const id = String(req.body?.id || "").trim().toLowerCase();
  if (!ID_RE.test(id) || id.length > 80) {
    return res.status(400).json({ ok: false, error: "URL name must be lowercase letters, numbers and dashes (e.g. n64-game-tower)." });
  }
  const { errors, values: v } = productFromBody(req.body || {});
  if (errors.length) return res.status(400).json({ ok: false, error: errors.join(" ") });
  try {
    await pool.execute(
      `INSERT INTO products (id, title, description, price_cents, category, tags, badge, featured, active, stock, holidays, photos, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, v.title, v.description, v.price_cents, v.category, v.tags, v.badge, v.featured, v.active, v.stock, v.holidays, v.photos, v.sort_order]
    );
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY") return res.status(409).json({ ok: false, error: "A product with that URL name already exists." });
    throw e;
  }
  res.json({ ok: true, id });
}));

router.put("/products/:id", asyncRoute(async (req, res) => {
  const id = String(req.params.id);
  const [[existing]] = await pool.query("SELECT photos FROM products WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ ok: false, error: "Product not found" });
  const { errors, values: v } = productFromBody(req.body || {});
  if (errors.length) return res.status(400).json({ ok: false, error: errors.join(" ") });
  await pool.execute(
    `UPDATE products SET title=?, description=?, price_cents=?, category=?, tags=?, badge=?, featured=?, active=?, stock=?, holidays=?, photos=?, sort_order=?
     WHERE id = ?`,
    [v.title, v.description, v.price_cents, v.category, v.tags, v.badge, v.featured, v.active, v.stock, v.holidays, v.photos, v.sort_order, id]
  );
  deleteUnusedMedia(parseJson(existing.photos, []), JSON.parse(v.photos));
  res.json({ ok: true });
}));

router.delete("/products/:id", asyncRoute(async (req, res) => {
  const id = String(req.params.id);
  const [[existing]] = await pool.query("SELECT photos FROM products WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ ok: false, error: "Product not found" });
  await pool.execute("DELETE FROM products WHERE id = ?", [id]);
  deleteUnusedMedia(parseJson(existing.photos, []), []);
  res.json({ ok: true });
}));

// Product photos arrive already resized to WebP by the admin page (full + thumb).
const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 2, fileSize: 8 * 1024 * 1024 },
});

router.post("/media", mediaUpload.fields([{ name: "full", maxCount: 1 }, { name: "thumb", maxCount: 1 }]), asyncRoute(async (req, res) => {
  const full = req.files?.full?.[0];
  const thumb = req.files?.thumb?.[0];
  // WebP normally; JPEG from browsers that can't make WebP (iPhone Safari)
  const kind = (f) => {
    if (!f) return null;
    const b = f.buffer;
    if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return "webp";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
    return null;
  };
  const ext = kind(full);
  if (!ext || kind(thumb) !== ext) return res.status(400).json({ ok: false, error: "Expected WebP or JPEG images." });

  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  fs.writeFileSync(path.join(PRODUCT_MEDIA_DIR, `${name}.${ext}`), full.buffer);
  fs.writeFileSync(path.join(PRODUCT_MEDIA_DIR, `${name}-thumb.${ext}`), thumb.buffer);
  res.json({ ok: true, src: `/api/media/products/${name}.${ext}` });
}));

// ---- Orders ----
router.get("/orders", asyncRoute(async (req, res) => {
  const status = String(req.query.status || "");
  const where = ORDER_STATUSES.includes(status) ? "WHERE o.status = ?" : "WHERE o.status <> 'expired'";
  const [rows] = await pool.query(
    `SELECT o.*, (SELECT MAX(created_at) FROM email_log e WHERE e.order_id = o.id AND e.ok = 1) AS emailed_at
     FROM orders o ${where} ORDER BY o.id DESC LIMIT 200`,
    ORDER_STATUSES.includes(status) ? [status] : []
  );
  res.json({
    ok: true,
    statuses: ORDER_STATUSES,
    orders: rows.map((o) => ({
      ...o,
      items: parseJson(o.items, []),
      shipping_address: parseJson(o.shipping_address, null),
    })),
  });
}));

router.patch("/orders/:id", asyncRoute(async (req, res) => {
  const b = req.body || {};
  const id = Number(req.params.id);
  const sets = [];
  const params = [];
  if (b.status !== undefined && !ORDER_STATUSES.includes(b.status)) {
    return res.status(400).json({ ok: false, error: "Invalid status" });
  }
  if (b.tracking !== undefined) { sets.push("tracking = ?"); params.push(String(b.tracking).slice(0, 255)); }
  if (b.admin_notes !== undefined) { sets.push("admin_notes = ?"); params.push(String(b.admin_notes).slice(0, 10000)); }
  if (!sets.length && b.status === undefined) return res.status(400).json({ ok: false, error: "Nothing to update" });
  if (sets.length) await pool.execute(`UPDATE orders SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
  // Status changes also take or give back stock (e.g. cancelling a paid order restocks its items)
  if (b.status !== undefined) await setOrderStatus(id, b.status);
  res.json({ ok: true });
}));

// ---- CSV export (for spreadsheets / taxes) ----
const csvCell = (v) => {
  if (v == null) return "";
  let t = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // stop spreadsheet formulas
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const toCsv = (cols, rows) => [cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => c[1](r)))]
  .map((line) => line.map(csvCell).join(",")).join("\r\n");

router.get("/export/:kind", asyncRoute(async (req, res) => {
  const kind = req.params.kind;
  let csv;
  if (kind === "orders") {
    const [rows] = await pool.query("SELECT * FROM orders WHERE status IN ('paid','shipped','cancelled') ORDER BY id");
    const money = (c) => (Number(c || 0) / 100).toFixed(2);
    csv = toCsv([
      ["Order", (o) => o.id],
      ["Status", (o) => o.status],
      ["Paid at", (o) => o.paid_at],
      ["Shipped at", (o) => o.shipped_at],
      ["Customer", (o) => o.customer_name],
      ["Email", (o) => o.customer_email],
      ["Items", (o) => parseJson(o.items, []).map((i) => `${i.qty} x ${i.title}`).join("; ")],
      ["Subtotal", (o) => money(o.subtotal_cents)],
      ["Shipping", (o) => money(o.shipping_cents)],
      ["Total", (o) => money(o.total_cents)],
      ["Ship to", (o) => {
        const a = parseJson(o.shipping_address, null)?.address || {};
        return [a.line1, a.line2, a.city, a.state, a.postal_code].filter(Boolean).join(", ");
      }],
      ["Tracking", (o) => o.tracking],
      ["Notes", (o) => o.admin_notes],
    ], rows);
  } else if (kind === "quotes") {
    const [rows] = await pool.query("SELECT * FROM quotes ORDER BY id");
    csv = toCsv([
      ["Quote", (q) => q.id],
      ["Received", (q) => q.created_at],
      ["Status", (q) => q.status],
      ["Name", (q) => q.name],
      ["Email", (q) => q.email],
      ["Phone", (q) => q.phone],
      ["Item", (q) => q.ref_name],
      ["Quantity", (q) => q.quantity],
      ["Needed by", (q) => q.deadline],
      ["Message", (q) => q.message],
      ["Notes", (q) => q.admin_notes],
    ], rows);
  } else {
    return res.status(404).json({ ok: false, error: "Unknown export" });
  }
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="n3dp-${kind}-${day}.csv"`);
  res.send("\uFEFF" + csv); // BOM so Excel reads accents correctly
}));

// ---- Settings ----
router.get("/settings", asyncRoute(async (req, res) => {
  res.json({ ok: true, settings: { ...(await getSettings()), emailConfigured: mailConfigured() } });
}));

router.put("/settings", asyncRoute(async (req, res) => {
  const b = req.body || {};
  const cents = (v) => Math.max(0, Math.round(Number(v || 0) * 100));
  const values = {
    shipping_flat_cents: String(cents(b.shippingFlat)),
    free_shipping_over_cents: String(cents(b.freeShippingOver)),
    shipping_note: String(b.shippingNote || "").slice(0, 300),
  };
  if (b.quoteAutoReply !== undefined) values.quote_auto_reply = b.quoteAutoReply ? "1" : "0";
  for (const [k, v] of Object.entries(values)) {
    await pool.execute("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v]);
  }
  res.json({ ok: true, settings: await getSettings() });
}));

export default router;

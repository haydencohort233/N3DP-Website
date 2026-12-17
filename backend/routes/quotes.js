// backend/routes/quotes.js — public quote form + file uploads
import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { pool } from "../lib/db.js";
import { notifyDiscord } from "../lib/discord.js";
import {
  rateLimit, getClientIp, makeUploadToken, verifyUploadToken,
  signFileLink, verifyFileLink,
} from "../lib/security.js";
import { QUOTE_UPLOAD_DIR } from "../lib/paths.js";
import { cleanDetails, detailLines } from "../lib/quoteDetails.js";
import { sendEmail, mailConfigured } from "../lib/mailer.js";
import { getSettings } from "../lib/shop.js";

// "We got your request" email. Kept short and doesn't repeat what they typed,
// so the form can't be used to send someone else arbitrary text.
async function sendQuoteReceived(id, clean) {
  if (!mailConfigured()) return;
  const { quoteAutoReply } = await getSettings();
  if (!quoteAutoReply) return;
  const first = clean.name.split(/\s+/)[0].replace(/[^\p{L}\p{N}'. -]/gu, "").slice(0, 40) || "there";
  const what = clean.ref_name ? ` for the ${clean.ref_name}` : "";
  await sendEmail({
    to: clean.email,
    subject: `We got your quote request (#${id})`,
    text:
      `Hi ${first},\n\nThanks for contacting Nashville3DPrints. We received your quote request${what} ` +
      `and will reply with a price within 24–72 hours.\n\nYour reference number is #${id}. ` +
      "If you have more photos, files or details, just reply to this email.\n\n" +
      "Thanks,\nNashville3DPrints\nnashville3dprints.com",
    kind: "quote_received",
    quoteId: id,
  });
}

const router = express.Router();

const quoteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: "Too many quote requests. Please try again in a few minutes." });
const uploadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: "Too many uploads. Please try again in a few minutes." });
const downloadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100, message: "Too many requests." });

// ---- Uploads ----
const ALLOWED_EXT = new Set([
  ".stl", ".3mf", ".step", ".stp", ".obj", ".zip",
  ".png", ".jpg", ".jpeg", ".webp",
]);

function safeBaseName(name) {
  return String(name || "file")
    .replace(/[/\\?%*:|"<>]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

function makeStoredName(original) {
  const ext = path.extname(original || "").toLowerCase();
  const base = safeBaseName(path.basename(original || "file", ext));
  const rand = crypto.randomBytes(10).toString("hex");
  return `${Date.now()}_${rand}_${base}${ext}`;
}

export const quoteUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, QUOTE_UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, makeStoredName(file.originalname)),
  }),
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return cb(new Error(`File type not allowed: ${ext}`));
    cb(null, true);
  },
  limits: { files: 5, fileSize: 25 * 1024 * 1024 },
});

// ---- Cloudflare Turnstile ----
async function verifyTurnstile(token, ip) {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return { ok: false, reason: "Missing TURNSTILE_SECRET" };
  if (!token) return { ok: false, reason: "Missing token" };

  const form = new URLSearchParams();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const data = await resp.json().catch(() => null);
  if (!data?.success) {
    const codes = Array.isArray(data?.["error-codes"]) ? data["error-codes"].join(",") : "failed";
    return { ok: false, reason: codes };
  }
  return { ok: true };
}

// ---- POST /api/quotes ----
router.post("/", quoteLimiter, async (req, res) => {
  const {
    name, email, phone, message,
    preferred_contact = "email",
    quantity = null, deadline = null,
    ref_type = "", ref_id = "", ref_name = "", ref_src = "",
    details = null,
    turnstileToken = "",
  } = req.body || {};

  try {
    const t = await verifyTurnstile(String(turnstileToken || ""), getClientIp(req));
    if (!t.ok) return res.status(400).json({ ok: false, error: `Captcha failed: ${t.reason || "unknown"}` });
  } catch {
    return res.status(500).json({ ok: false, error: "Captcha verification error" });
  }

  const clean = {
    name: String(name || "").trim().slice(0, 200),
    email: String(email || "").trim().slice(0, 200),
    phone: String(phone || "").trim().slice(0, 50),
    preferred_contact: preferred_contact === "phone" ? "phone" : "email",
    quantity: Number.isInteger(Number(quantity)) && Number(quantity) >= 1 ? Math.min(Number(quantity), 9999) : null,
    deadline: deadline === "" || deadline == null ? null : String(deadline).slice(0, 50),
    message: String(message || "").trim(), // was String(undefined) -> "undefined"
    ref_type: String(ref_type || "").trim().slice(0, 50),
    ref_id: String(ref_id || "").trim().slice(0, 120),
    ref_name: String(ref_name || "").trim().slice(0, 255),
    ref_src: String(ref_src || "").trim().slice(0, 500),
    details: cleanDetails(details),
  };

  if (clean.name.length < 2) return res.status(400).json({ ok: false, error: "Name is required" });
  if (!/\S+@\S+\.\S+/.test(clean.email)) return res.status(400).json({ ok: false, error: "Valid email is required" });
  const isCustomize = !!(clean.ref_type || clean.ref_id);
  if (!isCustomize && clean.message.length < 10) {
    return res.status(400).json({ ok: false, error: "Message is too short" });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO quotes
        (name, email, phone, preferred_contact, quantity, deadline, message, ref_type, ref_id, ref_name, ref_src, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [clean.name, clean.email, clean.phone, clean.preferred_contact, clean.quantity, clean.deadline,
       clean.message, clean.ref_type, clean.ref_id, clean.ref_name, clean.ref_src,
       clean.details ? JSON.stringify(clean.details) : null]
    );
    const id = result.insertId;

    const shortMsg = clean.message.length > 600 ? `${clean.message.slice(0, 600)}…` : clean.message;
    notifyDiscord([
      `**New Quote #${id}**`,
      `**Name:** ${clean.name}`,
      `**Email:** ${clean.email}`,
      clean.phone ? `**Phone:** ${clean.phone}` : null,
      `**Preferred:** ${clean.preferred_contact}`,
      clean.quantity ? `**Qty:** ${clean.quantity}` : null,
      clean.deadline ? `**Deadline:** ${clean.deadline}` : null,
      clean.ref_name ? `**Ref:** ${clean.ref_name} (${clean.ref_id || "no id"})` : null,
      clean.ref_src ? `**Ref Photo:** ${clean.ref_src}` : null,
      ...detailLines(clean.details).map((l) => `**${l.replace(": ", ":** ")}`),
      "",
      `**Message:** ${shortMsg || "(none)"}`,
    ].filter((x) => x !== null).join("\n"));

    sendQuoteReceived(id, clean).catch((e) => console.error("[mail] quote received:", e.message));

    return res.json({ ok: true, id, uploadToken: makeUploadToken(id) });
  } catch (e) {
    console.error("Quote insert failed:", e.message);
    return res.status(500).json({ ok: false, error: "Insert failed" });
  }
});

// ---- POST /api/quotes/:id/files ----
// Token + "no files yet" are checked BEFORE multer writes anything to disk.
async function requireUploadToken(req, res, next) {
  const quoteId = Number(req.params.id);
  if (!Number.isInteger(quoteId) || quoteId <= 0) {
    return res.status(400).json({ ok: false, error: "Invalid quote id" });
  }
  if (!verifyUploadToken(quoteId, req.get("x-upload-token"))) {
    return res.status(403).json({ ok: false, error: "The upload link expired." });
  }
  try {
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM quote_files WHERE quote_id = ?", [quoteId]);
    if (Number(rows?.[0]?.n) > 0) {
      return res.status(409).json({ ok: false, error: "Files were already uploaded for this quote." });
    }
  } catch {
    return res.status(500).json({ ok: false, error: "Upload failed" });
  }
  next();
}

function cleanup(files) {
  for (const f of files) {
    try { fs.unlinkSync(f.path); } catch {}
  }
}

router.post("/:id/files", uploadLimiter, requireUploadToken, quoteUpload.array("files", 5), async (req, res) => {
  const quoteId = Number(req.params.id);
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) return res.status(400).json({ ok: false, error: "No files uploaded" });

  const base = String(process.env.PUBLIC_API_BASE || "").replace(/\/+$/, "");
  if (!base) {
    cleanup(files);
    return res.status(500).json({ ok: false, error: "Missing PUBLIC_API_BASE" });
  }

  try {
    const [q] = await pool.query("SELECT id FROM quotes WHERE id = ? LIMIT 1", [quoteId]);
    if (!q?.length) {
      cleanup(files);
      return res.status(404).json({ ok: false, error: "Quote not found" });
    }

    const inserted = [];
    for (const f of files) {
      const [r] = await pool.execute(
        `INSERT INTO quote_files (quote_id, original_name, stored_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?)`,
        [quoteId, f.originalname, f.filename, f.mimetype || null, f.size || null]
      );
      inserted.push({ id: r.insertId, original_name: f.originalname, size_bytes: f.size });
    }

    // Signed links for Discord (7 days). Files are also always available in the admin.
    const expiresMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const links = inserted.map((it) => ({
      ...it,
      url: `${base}/api/quotes/${quoteId}/files/${it.id}?exp=${expiresMs}&sig=${signFileLink(it.id, expiresMs)}`,
    }));

    notifyDiscord([
      `**Files uploaded for Quote #${quoteId}**`,
      ...links.map((x) => `• ${x.original_name} (${Math.round((x.size_bytes || 0) / 1024)} KB)\n${x.url}`),
    ].join("\n"));

    return res.json({ ok: true, files: links.map(({ url, ...rest }) => rest) });
  } catch (e) {
    cleanup(files);
    console.error("Upload failed:", e.message);
    return res.status(500).json({ ok: false, error: "Upload failed" });
  }
});

// ---- GET /api/quotes/:quoteId/files/:fileId (signed Discord link) ----
router.get("/:quoteId/files/:fileId", downloadLimiter, async (req, res) => {
  const quoteId = Number(req.params.quoteId);
  const fileId = Number(req.params.fileId);
  const exp = Number(req.query.exp);

  if (!Number.isFinite(quoteId) || !Number.isFinite(fileId)) return res.status(400).send("Bad request");
  if (!Number.isFinite(exp) || exp < Date.now()) return res.status(403).send("Link expired — open the quote in the admin instead.");
  if (!verifyFileLink(fileId, exp, String(req.query.sig || ""))) return res.status(403).send("Invalid link");

  try {
    const [rows] = await pool.query(
      "SELECT original_name, stored_name, deleted_at FROM quote_files WHERE id = ? AND quote_id = ? LIMIT 1",
      [fileId, quoteId]
    );
    const f = rows?.[0];
    if (!f) return res.status(404).send("Not found");
    if (f.deleted_at) return res.status(410).send("This file was automatically deleted.");
    return res.download(path.join(QUOTE_UPLOAD_DIR, f.stored_name), f.original_name);
  } catch {
    return res.status(500).send("Download failed");
  }
});

export default router;

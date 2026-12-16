// backend/lib/security.js
// Rate limiting, client IP, signed tokens and admin password checks.
import crypto from "crypto";

export function getClientIp(req) {
  return String(req.headers["cf-connecting-ip"] || req.ip || req.socket?.remoteAddress || "unknown");
}

// ---- Simple in-memory rate limiter (no extra dependency) ----
export function rateLimit({ windowMs, max, message }) {
  const hits = new Map(); // ip -> { count, resetAt }

  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = getClientIp(req);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ ok: false, error: message });
    }
    next();
  };
}

// ---- HMAC helpers ----
function hmac(secret, data) {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Secrets: use env vars when set; otherwise a random per-process value
// (tokens then stop working after a restart, which is safe but less convenient).
const UPLOAD_TOKEN_SECRET =
  process.env.UPLOAD_TOKEN_SECRET || crypto.randomBytes(32).toString("hex");
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const FILE_LINK_SECRET = process.env.FILE_LINK_SECRET || "";

// ---- Upload tokens (quote form -> file upload) ----
const UPLOAD_TOKEN_TTL_MS = 30 * 60 * 1000;

export function makeUploadToken(quoteId) {
  const exp = Date.now() + UPLOAD_TOKEN_TTL_MS;
  return `${exp}.${hmac(UPLOAD_TOKEN_SECRET, `upload:${quoteId}.${exp}`)}`;
}

export function verifyUploadToken(quoteId, token) {
  const [expStr, sig] = String(token || "").split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false;
  return safeEqual(hmac(UPLOAD_TOKEN_SECRET, `upload:${quoteId}.${exp}`), sig);
}

// ---- Signed file links (sent to Discord) ----
export function signFileLink(fileId, expiresMs) {
  if (!FILE_LINK_SECRET) return "";
  return hmac(FILE_LINK_SECRET, `${fileId}.${expiresMs}`);
}

export function verifyFileLink(fileId, expiresMs, sig) {
  if (!FILE_LINK_SECRET) return false;
  return safeEqual(signFileLink(fileId, expiresMs), sig);
}

// ---- Admin password ----
// Preferred: ADMIN_PASSWORD_HASH made with `node scripts/hash-password.js`.
// Fallback: ADMIN_PASSWORD (plain text) — fine for getting started.
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function checkAdminPassword(password) {
  const stored = process.env.ADMIN_PASSWORD_HASH || "";
  if (stored.startsWith("scrypt$")) {
    const [, salt, hash] = stored.split("$");
    const test = crypto.scryptSync(String(password || ""), salt, 64).toString("hex");
    return safeEqual(test, hash);
  }
  const plain = process.env.ADMIN_PASSWORD || "";
  if (!plain) return false; // admin disabled until a password is configured
  return safeEqual(password, plain);
}

export function adminConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD);
}

// ---- Admin session tokens ----
const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function makeAdminToken() {
  const exp = Date.now() + ADMIN_SESSION_TTL_MS;
  return `${exp}.${hmac(ADMIN_SESSION_SECRET, `admin:${exp}`)}`;
}

export function requireAdmin(req, res, next) {
  const auth = String(req.get("authorization") || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (Number.isFinite(exp) && exp > Date.now() && sig && safeEqual(hmac(ADMIN_SESSION_SECRET, `admin:${exp}`), sig)) {
    return next();
  }
  return res.status(401).json({ ok: false, error: "Please log in again." });
}

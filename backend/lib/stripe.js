// backend/lib/stripe.js
// Tiny Stripe client using fetch (no SDK needed on cPanel).
import crypto from "crypto";
import { safeEqual } from "./security.js";

const API = (process.env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/+$/, "");

export function stripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

// Stripe expects form encoding with bracket notation: a[b][0][c]=1
function encodeForm(obj, prefix = "", out = []) {
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const k = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        if (v !== null && typeof v === "object") encodeForm(v, `${k}[${i}]`, out);
        else out.push(`${encodeURIComponent(`${k}[${i}]`)}=${encodeURIComponent(v)}`);
      });
    } else if (typeof value === "object") {
      encodeForm(value, k, out);
    } else {
      out.push(`${encodeURIComponent(k)}=${encodeURIComponent(value)}`);
    }
  }
  return out.join("&");
}

async function stripeRequest(method, endpoint, params) {
  const res = await fetch(`${API}/v1/${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params ? encodeForm(params) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Stripe error ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export function createCheckoutSession(params) {
  return stripeRequest("POST", "checkout/sessions", params);
}

/**
 * Verify a webhook's Stripe-Signature header.
 * https://docs.stripe.com/webhooks#verify-manually
 */
export function verifyWebhook(rawBody, signatureHeader, toleranceSec = 300) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("Missing STRIPE_WEBHOOK_SECRET");

  const parts = String(signatureHeader || "").split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length) throw new Error("Bad signature header");

  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) {
    throw new Error("Signature timestamp too old");
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${t}.${rawBody.toString("utf8")}`)
    .digest("hex");

  if (!sigs.some((s) => safeEqual(s, expected))) throw new Error("Signature mismatch");
  return JSON.parse(rawBody.toString("utf8"));
}

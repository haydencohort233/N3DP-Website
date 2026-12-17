// backend/lib/shop.js
// Shared product + settings helpers.
import { pool, parseJson } from "./db.js";

export function rowToProduct(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description || "",
    price: r.price_cents / 100,
    priceCents: r.price_cents,
    category: r.category || "",
    tags: parseJson(r.tags, []),
    badge: r.badge || null,
    featured: !!r.featured,
    active: !!r.active,
    stock: r.stock == null ? null : Number(r.stock), // null = made to order (no limit)
    holidays: parseJson(r.holidays, []),
    photos: parseJson(r.photos, []),
    sortOrder: r.sort_order,
  };
}

export async function getSettings() {
  const [rows] = await pool.query("SELECT k, v FROM settings");
  const s = Object.fromEntries(rows.map((r) => [r.k, r.v]));
  return {
    shippingFlatCents: Number(s.shipping_flat_cents || 0),
    freeShippingOverCents: Number(s.free_shipping_over_cents || 0),
    shippingNote: s.shipping_note || "",
    quoteAutoReply: s.quote_auto_reply !== "0",
  };
}

export function shippingFor(subtotalCents, settings) {
  if (settings.freeShippingOverCents > 0 && subtotalCents >= settings.freeShippingOverCents) return 0;
  return settings.shippingFlatCents;
}

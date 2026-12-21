// backend/routes/shop.js — public products, cart checkout, Stripe webhook
import express from "express";
import { pool, parseJson } from "../lib/db.js";
import { rateLimit } from "../lib/security.js";
import { rowToProduct, getSettings, shippingFor } from "../lib/shop.js";
import { createCheckoutSession, verifyWebhook, stripeConfigured } from "../lib/stripe.js";
import { notifyDiscord } from "../lib/discord.js";
import { SITE_URL } from "../lib/paths.js";
import { setOrderStatus, takeOrderStock } from "../lib/stock.js";

const router = express.Router();

const checkoutLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: "Too many checkout attempts. Please wait a few minutes." });

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

// ---- GET /api/products ----
router.get("/products", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM products WHERE active = 1 ORDER BY sort_order ASC, created_at DESC"
    );
    const settings = await getSettings();
    res.set("Cache-Control", "no-cache"); // always fresh after admin edits
    res.json({
      ok: true,
      products: rows.map(rowToProduct),
      shipping: { shippingFlatCents: settings.shippingFlatCents, freeShippingOverCents: settings.freeShippingOverCents, shippingNote: settings.shippingNote },
      checkoutEnabled: stripeConfigured(),
    });
  } catch (e) {
    console.error("Products failed:", e.message);
    res.status(500).json({ ok: false, error: "Could not load products" });
  }
});

// ---- POST /api/checkout  { items: [{ id, qty }] } ----
router.post("/checkout", checkoutLimiter, async (req, res) => {
  if (!stripeConfigured()) {
    return res.status(503).json({ ok: false, error: "Online checkout isn't available right now." });
  }

  const requested = Array.isArray(req.body?.items) ? req.body.items : [];
  const wanted = new Map();
  for (const it of requested.slice(0, 50)) {
    const id = String(it?.id || "");
    const qty = Math.floor(Number(it?.qty));
    if (!id || !Number.isFinite(qty) || qty < 1) continue;
    wanted.set(id, Math.min((wanted.get(id) || 0) + qty, 99));
  }
  if (!wanted.size) return res.status(400).json({ ok: false, error: "Your cart is empty." });

  try {
    const ids = [...wanted.keys()];
    const [rows] = await pool.query(
      `SELECT * FROM products WHERE active = 1 AND id IN (${ids.map(() => "?").join(",")})`,
      ids
    );
    const byId = new Map(rows.map((r) => [r.id, rowToProduct(r)]));

    // Prices always come from the database, never from the browser.
    const items = [];
    for (const [id, qty] of wanted) {
      const p = byId.get(id);
      if (!p) return res.status(409).json({ ok: false, error: "An item in your cart is no longer available.", productId: id });
      if (p.stock !== null && p.stock < qty) {
        return res.status(409).json({
          ok: false,
          error: p.stock === 0 ? `${p.title} is out of stock.` : `Only ${p.stock} of ${p.title} left.`,
          productId: id,
          stock: p.stock,
        });
      }
      items.push({ id, title: p.title, qty, price_cents: p.priceCents, image: p.photos?.[0]?.src || "" });
    }

    const settings = await getSettings();
    const subtotal = items.reduce((s, i) => s + i.price_cents * i.qty, 0);
    const pickup = req.body?.pickup === true; // local pickup in Nashville: free, no address
    const shipping = pickup ? 0 : shippingFor(subtotal, settings);

    // Hold the stock while the customer is on Stripe, so two people can't buy the last one.
    // Each limited item is taken only if enough is left at this exact moment.
    const conn = await pool.getConnection();
    let orderId;
    try {
      await conn.beginTransaction();
      for (const i of items) {
        const [r] = await conn.execute(
          "UPDATE products SET stock = stock - ? WHERE id = ? AND stock IS NOT NULL AND stock >= ?",
          [i.qty, i.id, i.qty]
        );
        if (!r.affectedRows && byId.get(i.id).stock !== null) {
          await conn.rollback();
          const [[now]] = await pool.query("SELECT stock FROM products WHERE id = ?", [i.id]);
          const left = Number(now?.stock || 0);
          return res.status(409).json({
            ok: false,
            error: left === 0 ? `${i.title} just sold out.` : `Only ${left} of ${i.title} left.`,
            productId: i.id,
            stock: left,
          });
        }
      }
      const [ins] = await conn.execute(
        `INSERT INTO orders (status, items, subtotal_cents, shipping_cents, total_cents, stock_held, pickup) VALUES ('pending', ?, ?, ?, ?, 1, ?)`,
        [JSON.stringify(items), subtotal, shipping, subtotal + shipping, pickup ? 1 : 0]
      );
      orderId = ins.insertId;
      await conn.commit();
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }

    const absolute = (src) => (src ? new URL(src, SITE_URL).toString() : undefined);

    let session;
    try {
      session = await createCheckoutSession({
        mode: "payment",
        // Stripe's shortest allowed: the held stock comes back 30 minutes after an unfinished checkout
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
        client_reference_id: String(orderId),
        metadata: { order_id: String(orderId) },
        line_items: items.map((i) => ({
          quantity: i.qty,
          price_data: {
            currency: "usd",
            unit_amount: i.price_cents,
            product_data: {
              name: i.title,
              images: i.image ? [absolute(i.image)] : undefined,
              metadata: { product_id: i.id },
            },
          },
        })),
        ...(pickup ? {} : {
          shipping_address_collection: { allowed_countries: ["US"] },
          shipping_options: [{
            shipping_rate_data: {
              type: "fixed_amount",
              display_name: shipping === 0 ? "Free shipping" : "Standard shipping",
              fixed_amount: { amount: shipping, currency: "usd" },
            },
          }],
        }),
        ...(pickup ? { custom_text: { submit: { message: "Local pickup in Nashville. We'll email you when your order is ready." } } } : {}),
        phone_number_collection: { enabled: true },
        success_url: `${SITE_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE_URL}/shop?cart=open`,
      });
    } catch (e) {
      // Stripe refused: give the stock back right away
      await setOrderStatus(orderId, "expired").catch(() => {});
      throw e;
    }

    await pool.execute("UPDATE orders SET stripe_session_id = ? WHERE id = ?", [session.id, orderId]);
    return res.json({ ok: true, url: session.url });
  } catch (e) {
    console.error("Checkout failed:", e.message);
    return res.status(500).json({ ok: false, error: "Checkout failed. Please try again." });
  }
});

// ---- GET /api/checkout/session/:id — order summary for the thank-you page ----
router.get("/checkout/session/:id", async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, status, items, subtotal_cents, shipping_cents, total_cents, pickup FROM orders WHERE stripe_session_id = ? LIMIT 1",
      [String(req.params.id)]
    );
    const o = rows[0];
    if (!o) return res.status(404).json({ ok: false, error: "Order not found" });
    res.json({
      ok: true,
      order: {
        id: o.id,
        status: o.status,
        items: parseJson(o.items, []).map(({ id, title, qty, price_cents }) => ({ id, title, qty, price_cents })),
        subtotalCents: o.subtotal_cents,
        shippingCents: o.shipping_cents,
        pickup: !!o.pickup,
        totalCents: o.total_cents,
      },
    });
  } catch {
    res.status(500).json({ ok: false, error: "Lookup failed" });
  }
});

// ---- POST /api/stripe/webhook (raw body — mounted before express.json in server.js) ----
export async function stripeWebhook(req, res) {
  let event;
  try {
    event = verifyWebhook(req.body, req.get("stripe-signature"));
  } catch (e) {
    console.warn("Webhook rejected:", e.message);
    return res.status(400).send(`Webhook error: ${e.message}`);
  }

  try {
    const session = event.data?.object || {};
    const paid =
      (event.type === "checkout.session.completed" && session.payment_status === "paid") ||
      event.type === "checkout.session.async_payment_succeeded";

    if (paid) await markPaid(session);
    if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      const [[order]] = await pool.query("SELECT id FROM orders WHERE stripe_session_id = ?", [session.id]);
      if (order) await setOrderStatus(order.id, "expired", { onlyFrom: ["pending"] }); // gives the held stock back
    }
    res.json({ received: true });
  } catch (e) {
    console.error("Webhook handling failed:", e.message);
    res.status(500).send("Webhook handler failed"); // Stripe will retry
  }
}

async function markPaid(session) {
  const details = session.customer_details || {};
  // Newer Stripe API versions put shipping under collected_information
  const ship = session.collected_information?.shipping_details || session.shipping_details || null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [upd] = await conn.execute(
      `UPDATE orders SET status = 'paid', paid_at = NOW(), customer_name = ?, customer_email = ?, customer_phone = ?, shipping_address = ?
       WHERE stripe_session_id = ? AND status IN ('pending', 'expired')`,
      [
        ship?.name || details.name || null,
        details.email || null,
        details.phone || null,
        ship ? JSON.stringify(ship) : null,
        session.id,
      ]
    );
    if (!upd.affectedRows) {
      await conn.rollback(); // already processed (Stripe retries are normal)
      return;
    }

    const [[order]] = await conn.query("SELECT * FROM orders WHERE stripe_session_id = ?", [session.id]);
    const items = parseJson(order.items, []);
    // Normally the stock was already held at checkout; this only takes it if the checkout had expired first.
    await takeOrderStock(conn, order.id);
    await conn.commit();

    const a = ship?.address || {};
    notifyDiscord([
      `**🛒 New Order #${order.id} — ${money(order.total_cents)}**`,
      ...items.map((i) => `• ${i.qty} × ${i.title} (${money(i.price_cents)})`),
      `**Customer:** ${order.customer_name || "?"} — ${order.customer_email || "?"}`,
      order.pickup ? "**📍 Local pickup**" : null,
      a.line1 ? `**Ship to:** ${[a.line1, a.line2, a.city, a.state, a.postal_code].filter(Boolean).join(", ")}` : null,
    ].filter(Boolean).join("\n"));
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export default router;

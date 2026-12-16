// backend/lib/stock.js
// Each order remembers whether it is currently holding stock (orders.stock_held).
//   checkout started      -> stock taken (held = 1)
//   checkout expired      -> stock given back (held = 0)
//   paid                  -> taken if not already held (e.g. paid after it expired)
//   cancelled in admin    -> given back
// Always call these inside a transaction (conn from pool.getConnection()).
import { pool, parseJson } from "./db.js";

async function lockOrder(conn, orderId) {
  const [[order]] = await conn.query("SELECT id, items, stock_held FROM orders WHERE id = ? FOR UPDATE", [orderId]);
  return order || null;
}

export async function releaseOrderStock(conn, orderId) {
  const order = await lockOrder(conn, orderId);
  if (!order || !order.stock_held) return;
  for (const i of parseJson(order.items, [])) {
    await conn.execute("UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL", [i.qty, i.id]);
  }
  await conn.execute("UPDATE orders SET stock_held = 0 WHERE id = ?", [orderId]);
}

// Used when an order becomes paid/shipped. A payment can't be refused, so this never fails on low stock.
export async function takeOrderStock(conn, orderId) {
  const order = await lockOrder(conn, orderId);
  if (!order || order.stock_held) return;
  for (const i of parseJson(order.items, [])) {
    await conn.execute("UPDATE products SET stock = GREATEST(stock - ?, 0) WHERE id = ? AND stock IS NOT NULL", [i.qty, i.id]);
  }
  await conn.execute("UPDATE orders SET stock_held = 1 WHERE id = ?", [orderId]);
}

// Statuses in which an order should hold stock.
export const HOLDS_STOCK = new Set(["pending", "paid", "shipped"]);

// Change an order's status and take or give back its stock to match.
// With `onlyFrom`, the change only happens if the order is currently in one of those statuses.
// Returns true if the order was changed.
export async function setOrderStatus(orderId, status, { onlyFrom = null } = {}) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.query("SELECT status FROM orders WHERE id = ? FOR UPDATE", [orderId]);
    if (!order || (onlyFrom && !onlyFrom.includes(order.status))) {
      await conn.rollback();
      return false;
    }
    await conn.execute(
      `UPDATE orders SET status = ?${status === "shipped" ? ", shipped_at = COALESCE(shipped_at, NOW())" : ""} WHERE id = ?`,
      [status, orderId]
    );
    if (HOLDS_STOCK.has(status)) await takeOrderStock(conn, orderId);
    else await releaseOrderStock(conn, orderId);
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

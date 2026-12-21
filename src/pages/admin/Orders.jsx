// src/pages/admin/Orders.jsx — paid orders, shipping status, tracking
import { useCallback, useEffect, useState } from "react";
import { useAdminApi, downloadAdminFile, fmtDate, fmtMoney, prettyStatus } from "./Admin";

// Best-guess tracking page from the number's format; falls back to a Google search
function trackingUrl(n) {
  const t = String(n || "").replace(/\s+/g, "");
  if (/^1Z[0-9A-Z]{16}$/i.test(t)) return `https://www.ups.com/track?tracknum=${t}`;
  if (/^(94|93|92|95)\d{18,20}$/.test(t)) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${t}`;
  if (/^\d{12}$|^\d{15}$/.test(t)) return `https://www.fedex.com/fedextrack/?trknbr=${t}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`track ${t}`)}`;
}

function shippedMessage(order, tracking) {
  const first = String(order.shipping_address?.name || order.customer_name || "").trim().split(/\s+/)[0] || "there";
  const items = order.items.map((i) => `- ${i.qty} × ${i.title}`).join("\n");
  const body =
    `Hi ${first},\n\nGood news: your order #${order.id} has shipped.\n\n${items}\n\n` +
    (tracking ? `Tracking: ${tracking}\n${trackingUrl(tracking)}\n\n` : "") +
    "Thanks for ordering from Nashville3DPrints!\nnashville3dprints.com";
  return { subject: `Your order #${order.id} has shipped`, body };
}

function readyMessage(order) {
  const first = String(order.customer_name || "").trim().split(/\s+/)[0] || "there";
  const items = order.items.map((i) => `  ${i.qty} × ${i.title}`).join("\n");
  return {
    subject: `Your order #${order.id} is ready for pickup`,
    body: `Hi ${first},\n\nYour order #${order.id} is ready to pick up in Nashville.\n\n${items}\n\nReply to this email or call (209) 202-3221 to set a time.\n\nThanks,\nNashville3DPrints`,
  };
}

function noticeFor(order, tracking) {
  return order.pickup ? readyMessage(order) : shippedMessage(order, tracking);
}

function shippedEmail(order, tracking) {
  const { subject, body } = noticeFor(order, tracking);
  return `mailto:${order.customer_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function OrderCard({ order, statuses, emailReady, onSaved }) {
  const { call } = useAdminApi();
  const [tracking, setTracking] = useState(order.tracking || "");
  const [notes, setNotes] = useState(order.admin_notes || "");
  const [msg, setMsg] = useState("");

  const save = async (patch) => {
    try {
      await call(`/orders/${order.id}`, { method: "PATCH", body: patch });
      setMsg("Saved");
      setTimeout(() => setMsg(""), 1500);
      onSaved();
    } catch (e) {
      setMsg(e.message);
    }
  };

  const sendShipped = async () => {
    if (!window.confirm(`Email the notice to ${order.customer_email}?`)) return;
    try {
      await call(`/orders/${order.id}/email`, { method: "POST", body: noticeFor(order, order.tracking) });
      setMsg("Shipping notice sent");
      onSaved();
    } catch (e) {
      setMsg(e.message);
    }
  };

  const ship = order.shipping_address;
  const a = ship?.address || {};

  return (
    <article className="adm-card">
      <div className="adm-item-top">
        <strong>Order #{order.id} · {fmtMoney(order.total_cents)}{order.pickup ? " · Pickup" : ""}</strong>
        <span className={`adm-pill adm-pill--${order.status}`}>{prettyStatus(order.status)}</span>
      </div>
      <div className="adm-item-meta">{fmtDate(order.paid_at || order.created_at)}</div>

      <ul className="adm-order-items">
        {order.items.map((i) => (
          <li key={i.id}><span>{i.qty} × {i.title}</span><span>{fmtMoney(i.price_cents * i.qty)}</span></li>
        ))}
        <li className="adm-muted"><span>{order.pickup ? "Local pickup" : "Shipping"}</span><span>{fmtMoney(order.shipping_cents)}</span></li>
      </ul>

      {order.customer_email && (
        <div className="adm-ship">
          <div><strong>{ship?.name || order.customer_name}</strong></div>
          {a.line1 && <div>{a.line1}{a.line2 ? `, ${a.line2}` : ""}</div>}
          {a.city && <div>{a.city}, {a.state} {a.postal_code}</div>}
          <div><a href={`mailto:${order.customer_email}?subject=${encodeURIComponent(`Your Nashville3DPrints order #${order.id}`)}`}>{order.customer_email}</a>{order.customer_phone ? ` · ${order.customer_phone}` : ""}</div>
        </div>
      )}

      <div className="adm-grid2">
        <label className="adm-field">
          Status
          <select value={order.status} onChange={(e) => save({ status: e.target.value })}>
            {statuses.map((s) => <option key={s} value={s}>{prettyStatus(s)}</option>)}
          </select>
        </label>
        <label className="adm-field">
          Tracking number
          <input value={tracking} onChange={(e) => setTracking(e.target.value)} onBlur={() => tracking !== (order.tracking || "") && save({ tracking })} />
        </label>
      </div>
      <label className="adm-field">
        Notes
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (order.admin_notes || "") && save({ admin_notes: notes })} />
      </label>
      <div className="adm-row adm-row--end">
        {msg && <span className="adm-ok">{msg}</span>}
        {order.emailed_at && <span className="adm-muted">Notice emailed {fmtDate(order.emailed_at)}</span>}
        {order.status === "shipped" && order.customer_email && (emailReady ? (
          <button className="adm-btn" onClick={sendShipped}>{order.emailed_at ? "Send notice again" : order.pickup ? "Email pickup notice" : "Email shipping notice"}</button>
        ) : (
          <a className="adm-btn" href={shippedEmail(order, order.tracking)}>{order.pickup ? "Email pickup notice" : "Email shipping notice"}</a>
        ))}
        {order.status === "paid" && (
          <button className="adm-btn adm-btn--primary" onClick={() => save({ status: "shipped", tracking })}>{order.pickup ? "Mark ready" : "Mark shipped"}</button>
        )}
      </div>
    </article>
  );
}

export default function Orders() {
  const { call, token, refreshSummary } = useAdminApi();
  const [filter, setFilter] = useState("paid");
  const [data, setData] = useState({ orders: [], statuses: [] });
  const [error, setError] = useState("");
  const [emailReady, setEmailReady] = useState(false);

  useEffect(() => {
    call("/email/status").then((d) => setEmailReady(!!d.configured)).catch(() => {});
  }, [call]);

  const load = useCallback(() => {
    call(`/orders?status=${filter}`).then(setData).catch((e) => setError(e.message));
  }, [call, filter]);

  useEffect(load, [load]);

  return (
    <section>
      <div className="adm-toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="paid">To ship</option>
          <option value="shipped">Shipped</option>
          <option value="">All (except abandoned)</option>
          <option value="pending">Checkout started</option>
          <option value="expired">Abandoned checkouts</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button className="adm-btn adm-btn--ghost adm-push" onClick={() => downloadAdminFile("/export/orders", token, "orders.csv").catch((e) => setError(e.message))}>
          Download CSV
        </button>
      </div>
      {error && <p className="adm-error">{error}</p>}
      {data.orders.length === 0 ? (
        <p className="adm-muted adm-pad">No orders here.</p>
      ) : (
        <div className="adm-cards">
          {data.orders.map((o) => (
            <OrderCard key={`${o.id}-${o.status}`} order={o} statuses={data.statuses} emailReady={emailReady} onSaved={() => { load(); refreshSummary(); }} />
          ))}
        </div>
      )}
      <p className="adm-muted adm-pad">Refunds are done in your Stripe dashboard; then set the order to “cancelled” here.</p>
    </section>
  );
}

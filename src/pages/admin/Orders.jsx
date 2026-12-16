// src/pages/admin/Orders.jsx — paid orders, shipping status, tracking
import { useCallback, useEffect, useState } from "react";
import { useAdminApi, fmtDate, fmtMoney, prettyStatus } from "./Admin";

function OrderCard({ order, statuses, onSaved }) {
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

  const ship = order.shipping_address;
  const a = ship?.address || {};

  return (
    <article className="adm-card">
      <div className="adm-item-top">
        <strong>Order #{order.id} · {fmtMoney(order.total_cents)}</strong>
        <span className={`adm-pill adm-pill--${order.status}`}>{prettyStatus(order.status)}</span>
      </div>
      <div className="adm-item-meta">{fmtDate(order.paid_at || order.created_at)}</div>

      <ul className="adm-order-items">
        {order.items.map((i) => (
          <li key={i.id}><span>{i.qty} × {i.title}</span><span>{fmtMoney(i.price_cents * i.qty)}</span></li>
        ))}
        <li className="adm-muted"><span>Shipping</span><span>{fmtMoney(order.shipping_cents)}</span></li>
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
        {order.status === "paid" && (
          <button className="adm-btn adm-btn--primary" onClick={() => save({ status: "shipped", tracking })}>Mark shipped</button>
        )}
      </div>
    </article>
  );
}

export default function Orders() {
  const { call, refreshSummary } = useAdminApi();
  const [filter, setFilter] = useState("paid");
  const [data, setData] = useState({ orders: [], statuses: [] });
  const [error, setError] = useState("");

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
      </div>
      {error && <p className="adm-error">{error}</p>}
      {data.orders.length === 0 ? (
        <p className="adm-muted adm-pad">No orders here.</p>
      ) : (
        <div className="adm-cards">
          {data.orders.map((o) => (
            <OrderCard key={`${o.id}-${o.status}`} order={o} statuses={data.statuses} onSaved={() => { load(); refreshSummary(); }} />
          ))}
        </div>
      )}
      <p className="adm-muted adm-pad">Refunds are done in your Stripe dashboard; then set the order to “cancelled” here.</p>
    </section>
  );
}

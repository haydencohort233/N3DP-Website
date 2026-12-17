// src/pages/admin/Settings.jsx — shipping and email settings
import { useEffect, useState } from "react";
import { useAdminApi } from "./Admin";

export default function Settings() {
  const { call } = useAdminApi();
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    call("/settings").then(({ settings: s }) =>
      setForm({
        shippingFlat: (s.shippingFlatCents / 100).toFixed(2),
        freeShippingOver: s.freeShippingOverCents ? (s.freeShippingOverCents / 100).toFixed(2) : "",
        shippingNote: s.shippingNote,
        quoteAutoReply: s.quoteAutoReply,
        emailConfigured: s.emailConfigured,
      })
    );
  }, [call]);

  const save = async (e) => {
    e.preventDefault();
    try {
      await call("/settings", { method: "PUT", body: form });
      setMsg("Saved");
    } catch (err) {
      setMsg(err.message);
    }
    setTimeout(() => setMsg(""), 2000);
  };

  if (!form) return <p className="adm-pad">Loading…</p>;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form className="adm-panel adm-settings" onSubmit={save}>
      <h2>Shipping</h2>
      <label className="adm-field">
        Flat shipping rate ($)
        <input type="number" min="0" step="0.01" value={form.shippingFlat} onChange={set("shippingFlat")} />
      </label>
      <label className="adm-field">
        Free shipping on orders over ($)
        <input type="number" min="0" step="0.01" value={form.freeShippingOver} onChange={set("freeShippingOver")} placeholder="Leave blank for no free shipping" />
      </label>
      <label className="adm-field">
        Shipping note (shown in cart and on products)
        <input value={form.shippingNote} onChange={set("shippingNote")} maxLength={300} />
      </label>
      <h2>Email</h2>
      <p className={form.emailConfigured ? "adm-ok" : "adm-muted"}>
        {form.emailConfigured
          ? "Email is set up. Replies and notices are sent from your Gmail and show in its Sent folder."
          : "Email isn't set up yet. Add GMAIL_APP_PASSWORD in DirectAdmin to send from the site; until then the buttons open your own email app."}
      </p>
      <label className="adm-check">
        <input type="checkbox" checked={!!form.quoteAutoReply} onChange={(e) => setForm((f) => ({ ...f, quoteAutoReply: e.target.checked }))} />
        Email customers a “we got your request” note when they send a quote
      </label>
      <div className="adm-row adm-row--end">
        {msg && <span className="adm-ok">{msg}</span>}
        <button className="adm-btn adm-btn--primary">Save</button>
      </div>
    </form>
  );
}

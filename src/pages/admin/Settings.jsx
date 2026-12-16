// src/pages/admin/Settings.jsx — shipping settings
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
      <div className="adm-row adm-row--end">
        {msg && <span className="adm-ok">{msg}</span>}
        <button className="adm-btn adm-btn--primary">Save</button>
      </div>
    </form>
  );
}

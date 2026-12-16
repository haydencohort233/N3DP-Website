// src/pages/admin/Quotes.jsx — quote list + detail (status, notes, files, preserve)
import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAdminApi, fmtDate, prettyStatus } from "./Admin";
import { apiUrl } from "../../config/api";
import { PURPOSES, STARTING_POINTS, USES } from "../../config/quoteOptions";

const labelOf = (list, v) => list.find((o) => o.value === v)?.label || v;

// The quote form's structured answers (quotes.details JSON)
function detailRows(raw) {
  let d = raw;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch { d = null; } }
  if (!d || typeof d !== "object") return [];
  return [
    ["Project", d.purpose && labelOf(PURPOSES, d.purpose)],
    ["Starting from", d.starting_point && labelOf(STARTING_POINTS, d.starting_point)],
    ["Size", d.size],
    ["Color", d.color],
    ["Use", d.use && labelOf(USES, d.use)],
    ["Material", d.material],
    ["Infill", d.strength],
    ["Layer height", d.quality],
  ].filter(([, v]) => v);
}

function QuoteDetail({ id, statuses, onChanged }) {
  const { call, token } = useAdminApi();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    call(`/quotes/${id}`)
      .then((d) => { setData(d); setNotes(d.quote.admin_notes || ""); setError(""); })
      .catch((e) => setError(e.message));
  }, [call, id]);

  useEffect(load, [load]);

  const update = async (patch, note = "Saved") => {
    try {
      await call(`/quotes/${id}`, { method: "PATCH", body: patch });
      setMsg(note);
      setTimeout(() => setMsg(""), 1500);
      load();
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };

  const download = async (file) => {
    const res = await fetch(apiUrl(`/api/admin/quotes/${id}/files/${file.id}`), { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error || "Download failed");
      return;
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = file.original_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const remove = async () => {
    if (!window.confirm(`Delete quote #${id} and its files permanently? This can't be undone.`)) return;
    await call(`/quotes/${id}`, { method: "DELETE" });
    onChanged();
    navigate("/admin/quotes");
  };

  if (error && !data) return <div className="adm-panel"><p className="adm-error">{error}</p></div>;
  if (!data) return <div className="adm-panel">Loading…</div>;
  const q = data.quote;
  const liveFiles = data.files.filter((f) => !f.deleted_at);

  return (
    <div className="adm-panel">
      <div className="adm-panel-head">
        <h2>Quote #{q.id}</h2>
        <Link to="/admin/quotes" className="adm-close" aria-label="Close">✕</Link>
      </div>
      <p className="adm-muted">{fmtDate(q.created_at)}</p>

      <dl className="adm-dl">
        <dt>Name</dt><dd>{q.name}</dd>
        <dt>Email</dt><dd><a href={`mailto:${q.email}?subject=${encodeURIComponent(`Your 3D printing quote #${q.id}`)}`}>{q.email}</a></dd>
        {q.phone && (<><dt>Phone</dt><dd><a href={`tel:${q.phone}`}>{q.phone}</a></dd></>)}
        <dt>Prefers</dt><dd>{q.preferred_contact}</dd>
        {q.quantity && (<><dt>Quantity</dt><dd>{q.quantity}</dd></>)}
        {q.deadline && (<><dt>Needed by</dt><dd>{q.deadline}</dd></>)}
        {detailRows(q.details).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
        {q.ref_name && (
          <>
            <dt>Reference</dt>
            <dd>
              <a href={q.ref_type === "product" ? `/shop/${q.ref_id}` : `/gallery/${q.ref_id}`} target="_blank" rel="noreferrer">{q.ref_name}</a>
              {q.ref_src && <img className="adm-ref-img" src={q.ref_src} alt="" />}
            </dd>
          </>
        )}
      </dl>

      <h3>Message</h3>
      <p className="adm-message">{q.message || <em className="adm-muted">(no message)</em>}</p>

      <label className="adm-field">
        Status
        <select value={q.status} onChange={(e) => update({ status: e.target.value })}>
          {statuses.map((s) => <option key={s} value={s}>{prettyStatus(s)}</option>)}
        </select>
      </label>

      <label className="adm-field">
        Private notes
        <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Price quoted, filament, follow-up dates…" />
      </label>
      <button className="adm-btn" onClick={() => update({ admin_notes: notes }, "Notes saved")} disabled={notes === (q.admin_notes || "")}>Save notes</button>

      <h3>Files</h3>
      {data.files.length === 0 ? (
        <p className="adm-muted">No files uploaded.</p>
      ) : (
        <ul className="adm-files">
          {data.files.map((f) => (
            <li key={f.id} className={f.deleted_at ? "is-deleted" : ""}>
              {f.deleted_at ? (
                <span>{f.original_name} — <em>auto-deleted {fmtDate(f.deleted_at)}</em></span>
              ) : (
                <>
                  <button className="adm-link" onClick={() => download(f)}>{f.original_name}</button>
                  <span className="adm-muted">
                    {Math.round((f.size_bytes || 0) / 1024)} KB · {q.preserve_files ? "kept permanently" : `deletes ${new Date(f.delete_after).toLocaleDateString()}`}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {liveFiles.length > 0 && (
        <label className="adm-check">
          <input type="checkbox" checked={!!q.preserve_files} onChange={(e) => update({ preserve_files: e.target.checked }, e.target.checked ? "Files will be kept" : "Files will auto-delete")} />
          Preserve files (don't auto-delete after {data.retentionDays} days)
        </label>
      )}

      <div className="adm-row adm-row--end">
        {msg && <span className="adm-ok">{msg}</span>}
        {error && <span className="adm-error">{error}</span>}
        <button className="adm-btn adm-btn--danger" onClick={remove}>Delete quote</button>
      </div>
    </div>
  );
}

export default function Quotes() {
  const { call, refreshSummary } = useAdminApi();
  const { id } = useParams();
  const [filter, setFilter] = useState("open");
  const [search, setSearch] = useState("");
  const [data, setData] = useState({ quotes: [], statuses: [] });
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ status: filter, q: search }).toString();
    call(`/quotes?${qs}`).then(setData).catch((e) => setError(e.message));
  }, [call, filter, search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  return (
    <div className={`adm-split${id ? " has-detail" : ""}`}>
      <section className="adm-list">
        <div className="adm-toolbar">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="open">Open</option>
            <option value="">All</option>
            {data.statuses.map((s) => <option key={s} value={s}>{prettyStatus(s)}</option>)}
          </select>
          <input type="search" placeholder="Search name, email, message, #" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {error && <p className="adm-error">{error}</p>}
        {data.quotes.length === 0 ? (
          <p className="adm-muted adm-pad">No quotes here.</p>
        ) : (
          <ul className="adm-items">
            {data.quotes.map((q) => (
              <li key={q.id}>
                <Link to={`/admin/quotes/${q.id}`} className={String(q.id) === id ? "is-active" : ""}>
                  <div className="adm-item-top">
                    <strong>#{q.id} {q.name}</strong>
                    <span className={`adm-pill adm-pill--${q.status}`}>{prettyStatus(q.status)}</span>
                  </div>
                  <div className="adm-item-sub">
                    {q.ref_name ? `Re: ${q.ref_name} · ` : ""}{q.preview || "(no message)"}
                  </div>
                  <div className="adm-item-meta">
                    {fmtDate(q.created_at)}{q.file_count > 0 && ` · 📎 ${q.file_count}`}{q.preserve_files ? " · 🔒" : ""}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {id && <QuoteDetail key={id} id={id} statuses={data.statuses} onChanged={() => { load(); refreshSummary(); }} />}
    </div>
  );
}

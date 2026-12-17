// src/pages/admin/Quotes.jsx — quote list + detail (status, notes, files, preserve)
import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAdminApi, downloadAdminFile, fmtDate, prettyStatus } from "./Admin";
import { PURPOSES, STARTING_POINTS, USES } from "../../config/quoteOptions";
import REPLY_TEMPLATES, { fillTemplate } from "./replyTemplates";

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

// Pick a canned reply, adjust it, then open it in your email app or copy it
function QuoteReply({ quote, emailReady, onSent, onEmailed }) {
  const { call } = useAdminApi();
  const [key, setKey] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("5–7");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [copied, setCopied] = useState(false);
  const tpl = REPLY_TEMPLATES.find((t) => t.key === key);

  // Refill the draft whenever the template or its numbers change
  useEffect(() => {
    if (!tpl) return;
    const first = String(quote.name || "").trim().split(/\s+/)[0] || "there";
    const money = price ? `$${Number(price).toFixed(2)}` : "";
    const values = {
      name: first,
      id: quote.id,
      item: quote.ref_name ? ` for the ${quote.ref_name}` : "",
      qty: quote.quantity > 1 ? `${quote.quantity} of them` : "it",
      price: money || "{price}",
      days,
    };
    setSubject(fillTemplate(tpl.subject, values));
    setBody(fillTemplate(tpl.body, values));
  }, [tpl, price, days, quote.id, quote.name, quote.ref_name, quote.quantity]);

  const priceMissing = tpl?.needsPrice && !(Number(price) > 0);
  const mailto = `mailto:${quote.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const noteFor = () => (tpl.needsPrice ? `Quoted ${Number(price).toFixed(2)}, ${days} days` : `Sent "${tpl.label}" reply`);

  // Fallback when the site can't send: open the user's own email app
  const afterSend = () => onSent(tpl.status, noteFor());

  // The site sends it through Gmail, then logs it and updates the status itself
  const send = async () => {
    if (/\{\w+\}/.test(subject + body) && !window.confirm("The message still has a {placeholder} in it. Send anyway?")) return;
    setSending(true);
    setSendError("");
    try {
      await call(`/quotes/${quote.id}/email`, {
        method: "POST",
        body: { subject, body, status: tpl.status || null, note: `Emailed: ${noteFor()}`, kind: tpl.key },
      });
      setKey("");
      setPrice("");
      onEmailed();
    } catch (e) {
      setSendError(e.message);
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(`${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="adm-reply">
      <h3>Reply</h3>
      <div className="adm-chips" role="group" aria-label="Reply template">
        {REPLY_TEMPLATES.map((t) => (
          <button key={t.key} type="button" className={`adm-chip${key === t.key ? " is-on" : ""}`} aria-pressed={key === t.key} onClick={() => setKey(key === t.key ? "" : t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {tpl && (
        <>
          {tpl.needsPrice && (
            <div className="adm-grid2">
              <label className="adm-field">
                Total price ($)
                <input type="number" min="0" step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} autoFocus />
              </label>
              <label className="adm-field">
                Ready in (days)
                <input value={days} onChange={(e) => setDays(e.target.value)} />
              </label>
            </div>
          )}
          <label className="adm-field">
            Subject
            <input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="adm-field">
            Message
            <textarea rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <div className="adm-row">
            {priceMissing ? (
              <span className="adm-muted">Enter a price to send this.</span>
            ) : emailReady ? (
              <button type="button" className="adm-btn adm-btn--primary" onClick={send} disabled={sending}>
                {sending ? "Sending…" : `Send to ${quote.email}`}
              </button>
            ) : (
              <a className="adm-btn adm-btn--primary" href={mailto} onClick={afterSend}>Open in email</a>
            )}
            <button type="button" className="adm-btn" onClick={copy} disabled={priceMissing}>{copied ? "Copied" : "Copy text"}</button>
            {tpl.status && <span className="adm-muted">Sending marks it “{prettyStatus(tpl.status)}”.</span>}
          </div>
          {sendError && <p className="adm-error">{sendError} You can still use Copy text.</p>}
        </>
      )}
    </div>
  );
}

function QuoteDetail({ id, statuses, onChanged }) {
  const { call, token } = useAdminApi();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [emailReady, setEmailReady] = useState(false);

  useEffect(() => {
    call("/email/status").then((d) => setEmailReady(!!d.configured)).catch(() => {});
  }, [call]);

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

  const download = (file) =>
    downloadAdminFile(`/quotes/${id}/files/${file.id}`, token, file.original_name).catch((e) => setError(e.message));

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

      <QuoteReply
        quote={q}
        emailReady={emailReady}
        onEmailed={() => { setMsg("Email sent"); setTimeout(() => setMsg(""), 2500); load(); onChanged(); }}
        onSent={(status, note) => {
          // Log what was sent in the private notes and move the status along
          const stamp = new Date().toLocaleDateString();
          const nextNotes = [notes.trim(), `${stamp}: ${note}`].filter(Boolean).join("\n");
          setNotes(nextNotes);
          update({ admin_notes: nextNotes, ...(status && status !== q.status ? { status } : {}) }, "Reply logged");
        }}
      />

      {data.emails?.length > 0 && (
        <>
          <h3>Emails</h3>
          <ul className="adm-emails">
            {data.emails.map((e) => (
              <li key={e.id} className={e.ok ? "" : "is-failed"}>
                <span>{e.subject}</span>
                <span className="adm-muted">
                  {fmtDate(e.created_at)} · {e.kind === "quote_received" ? "automatic" : "sent from admin"}
                  {e.ok ? "" : ` · failed: ${e.error}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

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
  const { call, token, refreshSummary } = useAdminApi();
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
          <button className="adm-btn adm-btn--ghost" title="Download all quotes as a spreadsheet" onClick={() => downloadAdminFile("/export/quotes", token, "quotes.csv").catch((e) => setError(e.message))}>
            CSV
          </button>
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

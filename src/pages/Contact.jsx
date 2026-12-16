// src/pages/Contact.jsx — quote form (/order) and "customize this item" form (/order?refId=…)
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { API_BASE } from "../config/api";
import SEO from "../components/SEO";
import seoConfig from "../config/Seo";
import config from "../config";
import galleryData from "../config/galleryData";
import { useShopData } from "../context/ShopContext";
import OptimizedImage from "../components/OptimizedImage";
import FileDrop, { checkFiles, fmtSize } from "../components/FileDrop";
import {
  PURPOSES, STARTING_POINTS, USES, MATERIALS, STRENGTHS, QUALITIES, MAX_FILES,
} from "../config/quoteOptions";
import "../css/Contact.css";

// ---------------------------------------------------------------------------
// Reference item (?refId=…) — a gallery photo or a shop product
// ---------------------------------------------------------------------------
function normalizePhotos(item) {
  if (!item) return [];
  const list = Array.isArray(item.photos) && item.photos.length ? item.photos
    : Array.isArray(item.images) && item.images.length ? item.images.map((im) => (typeof im === "string" ? { src: im } : im))
    : item.src ? [{ src: item.src }] : [];
  return list.filter((p) => p && p.src).map((p) => ({
    src: p.src, label: p.label || "", title: p.title || "", tags: Array.isArray(p.tags) ? p.tags : [],
  }));
}

function getRef(params, products) {
  const refId = params.get("refId") || "";
  if (!refId) return { hasRef: false };
  const g = galleryData.find((x) => String(x.id) === refId);
  const p = !g && products.find((x) => String(x.id) === refId);
  const item = g || p || null;
  if (!item) return { hasRef: true, refId, refType: "gallery", refName: "", refSrc: "" };
  const photos = normalizePhotos(item);
  const idx = Math.max(0, Math.min(Number(params.get("refPhotoIndex")) || 0, photos.length - 1));
  const photo = photos[idx];
  return {
    hasRef: true,
    refId,
    refType: g ? "gallery" : "product",
    refName: photo?.title?.trim() || item.title || "",
    refSrc: photo?.src || item.src || "",
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const isValidEmail = (v) => /\S+@\S+\.\S+/.test(String(v || "").trim());

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "+12092023221" -> "(209) 202-3221"
function prettyPhone(v) {
  const d = String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(v || "");
}

const apiPath = (p) => (API_BASE ? `${API_BASE}${p}` : p);

/** Upload with progress (fetch can't report upload progress). Resolves to "" or an error message. */
function uploadFiles(quoteId, token, files, onProgress) {
  return new Promise((resolve) => {
    const fd = new FormData();
    for (const f of files.slice(0, MAX_FILES)) fd.append("files", f);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiPath(`/api/quotes/${quoteId}/files`));
    xhr.setRequestHeader("X-Upload-Token", token || "");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve("");
      let msg = "";
      try { msg = JSON.parse(xhr.responseText)?.error || ""; } catch {}
      resolve(msg || (xhr.status === 413 ? "The files were too large." : `Upload error ${xhr.status}.`));
    };
    xhr.onerror = () => resolve("The connection dropped while sending the files.");
    xhr.send(fd);
  });
}

const EMPTY_FORM = {
  name: "", email: "", phone: "", preferredContact: "email",
  purpose: "", startingPoint: "", message: "",
  quantity: "", size: "", color: "", use: "", deadline: "",
  material: "", strength: "", quality: "",
  company: "", // honeypot
};

// ---------------------------------------------------------------------------
// Small UI pieces
// ---------------------------------------------------------------------------
function Section({ n, title, sub, children }) {
  return (
    <fieldset className="qf-section">
      <legend className="qf-legend">
        <span className="qf-step" aria-hidden="true">{n}</span>
        {title}
      </legend>
      {sub && <p className="qf-sub">{sub}</p>}
      {children}
    </fieldset>
  );
}

function ChoiceGroup({ name, options, value, onChange, columns = "auto", withHint = false }) {
  return (
    <div className={`qf-choices qf-choices--${columns}`} role="radiogroup" aria-label={name}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={`qf-choice${on ? " is-on" : ""}`}
            onClick={() => onChange(on ? "" : o.value)}
          >
            {o.icon && <span className="qf-choice-icon" aria-hidden="true">{o.icon}</span>}
            <span className="qf-choice-label">{o.label}</span>
            {withHint && o.hint && <span className="qf-choice-hint">{o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

function QtyStepper({ value, onChange, min = 1, max = 999, label = "Quantity" }) {
  const n = Number(value) || 0;
  return (
    <div className="contact-qty" role="group" aria-label={label}>
      <button type="button" className="contact-qty-btn" onClick={() => onChange(String(Math.max(min, n - 1)))} aria-label="Decrease quantity" disabled={n <= min}>−</button>
      <input
        className="contact-qty-input"
        inputMode="numeric"
        value={value}
        placeholder="1"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, String(max).length))}
        aria-label={label}
      />
      <button type="button" className="contact-qty-btn" onClick={() => onChange(String(Math.min(max, (n || 0) + 1)))} aria-label="Increase quantity" disabled={n >= max}>+</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Contact() {
  const { site } = config;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { products } = useShopData();
  const ref = useMemo(() => getRef(searchParams, products), [searchParams, products]);
  const isCustomize = ref.hasRef;

  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, quantity: ref.hasRef ? "1" : "" }));
  const setField = (key, val) => setForm((p) => ({ ...p, [key]: val }));
  const [files, setFiles] = useState([]);
  const [refExpanded, setRefExpanded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [touched, setTouched] = useState(false); // show the "still needed" list after a first submit attempt
  const [status, setStatus] = useState({ state: "idle", message: "" });
  const [progress, setProgress] = useState(null);

  // --- Turnstile (always mounted, so it renews itself when a token expires) ---
  const TURNSTILE_SITE_KEY = import.meta.env.REACT_APP_TURNSTILE_SITE_KEY || "";
  const turnstileElRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileError, setTurnstileError] = useState("");

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !turnstileElRef.current) return;
    let cancelled = false;
    const tryRender = () => {
      if (cancelled) return false;
      if (!window.turnstile) return false;
      if (turnstileWidgetIdRef.current == null) {
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileElRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: (token) => { setTurnstileToken(token || ""); setTurnstileError(""); },
          "expired-callback": () => setTurnstileToken(""),
          "error-callback": () => { setTurnstileToken(""); setTurnstileError("The spam check failed to load"); },
        });
      }
      return true;
    };
    if (tryRender()) return;
    const id = setInterval(() => { if (tryRender()) clearInterval(id); }, 200);
    return () => {
      cancelled = true;
      clearInterval(id);
      try {
        if (window.turnstile && turnstileWidgetIdRef.current != null) {
          window.turnstile.remove(turnstileWidgetIdRef.current);
          turnstileWidgetIdRef.current = null;
        }
      } catch {}
    };
  }, [TURNSTILE_SITE_KEY]);

  const resetTurnstile = () => {
    setTurnstileToken("");
    try { if (window.turnstile && turnstileWidgetIdRef.current != null) window.turnstile.reset(turnstileWidgetIdRef.current); } catch {}
  };

  // --- What's still needed before sending ---
  const fileProblem = useMemo(() => checkFiles(files), [files]);
  const missing = [];
  if (form.name.trim().length < 2) missing.push("your name");
  if (!isValidEmail(form.email)) missing.push("a valid email");
  if (!isCustomize && form.message.trim().length < 10) missing.push("a short description of your project (10+ characters)");
  if (isCustomize && !(Number(form.quantity) >= 1)) missing.push("a quantity");
  if (fileProblem) missing.push("a fix for the file problem above");
  if (TURNSTILE_SITE_KEY && !turnstileToken) missing.push("the spam check");
  const sending = status.state === "sending";
  const ready = missing.length === 0 && !sending;

  const startHint = STARTING_POINTS.find((s) => s.value === form.startingPoint)?.hint;
  const useHint = USES.find((u) => u.value === form.use)?.hint;

  async function onSubmit(e) {
    e.preventDefault();
    if (form.company.trim()) return; // bot
    setTouched(true);
    if (!ready) {
      setStatus({ state: "error", message: "" });
      return;
    }

    setStatus({ state: "sending", message: "Sending your request…" });
    setProgress(null);

    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      preferred_contact: form.preferredContact === "phone" ? "phone" : "email",
      quantity: Number(form.quantity) >= 1 ? Number(form.quantity) : null,
      deadline: form.deadline || null,
      message: form.message.trim(),
      ref_type: ref.hasRef ? ref.refType : null,
      ref_id: ref.refId || null,
      ref_name: ref.refName || null,
      ref_src: ref.refSrc || null,
      details: {
        purpose: form.purpose,
        starting_point: isCustomize ? "" : form.startingPoint,
        size: form.size,
        color: form.color,
        use: form.use,
        material: form.material,
        strength: form.strength,
        quality: form.quality,
      },
      turnstileToken,
    };

    try {
      const res = await fetch(apiPath("/api/quotes"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Your request couldn't be sent. Please try again.");

      const quoteId = data?.id ?? null;
      let fileWarning = "";
      if (quoteId && files.length) {
        setStatus({ state: "sending", message: `Uploading ${files.length === 1 ? "your file" : `${files.length} files`}…` });
        setProgress(0);
        fileWarning = await uploadFiles(quoteId, data?.uploadToken, files, setProgress);
      }

      setStatus({ state: "success", quoteId, fileWarning, fileNames: files.map((f) => f.name), email: form.email.trim() });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setStatus({ state: "error", message: err?.message || "Something went wrong. Please try again." });
      if (TURNSTILE_SITE_KEY) resetTurnstile(); // a token only works once
    } finally {
      setProgress(null);
    }
  }

  const clearReference = () => {
    setRefExpanded(false);
    setField("quantity", "");
    const next = new URLSearchParams(searchParams);
    ["refId", "refPhotoIndex"].forEach((k) => next.delete(k));
    setSearchParams(next, { replace: true });
  };

  // ── Success screen ──
  if (status.state === "success") {
    const contactEmail = site?.contactEmail || seoConfig?.business?.email || "";
    const contactPhone = site?.contactPhone || seoConfig?.business?.telephone || "";
    const phoneHref = contactPhone ? `tel:${String(contactPhone).replace(/[^\d+]/g, "")}` : "";
    const phoneText = prettyPhone(contactPhone);
    const when = isCustomize ? "24 hours" : "24–72 hours";

    return (
      <main className="contact-page">
        <SEO title={`${isCustomize ? "Order" : "Quote"} Sent — ${site.name}`} description="Request successfully sent." noindex />
        <header className="contact-hero">
          <div className="qf-success-icon" aria-hidden="true">✓</div>
          <h1 className="contact-title">{isCustomize ? "Order request received!" : "Quote request sent!"}</h1>
          <p className="contact-subtitle">Thanks{form.name ? `, ${form.name.trim().split(" ")[0]}` : ""}! Here's what happens next.</p>
        </header>
        <section className="contact-shell">
          <div className="contact-success-card" role="status" aria-live="polite">
            {status.quoteId ? <div className="contact-success-id">Reference #{status.quoteId}</div> : null}

            {status.fileWarning ? (
              <div className="contact-success-warning" role="alert">
                <strong>Your request was sent, but your files didn't upload.</strong> {status.fileWarning}{" "}
                Please email {status.fileNames?.length ? <>({status.fileNames.join(", ")}) </> : null}
                {contactEmail ? <>to <a href={`mailto:${contactEmail}?subject=${encodeURIComponent(`Files for quote #${status.quoteId}`)}`}>{contactEmail}</a></> : "to us"}
                {" "}and mention reference #{status.quoteId}.
              </div>
            ) : null}

            <ol className="qf-next">
              <li><strong>We review it</strong> — {status.fileNames?.length && !status.fileWarning ? "including your files, " : ""}usually the same day.</li>
              <li><strong>You get a price</strong> at <strong>{status.email}</strong> within {when}{form.preferredContact === "phone" && form.phone ? " (or a text, as you asked)" : ""}.</li>
              <li><strong>We print it</strong> once you approve the price.</li>
            </ol>

            {(contactEmail || contactPhone) && (
              <div className="contact-success-contact">
                <div className="contact-success-contact-title">Need us sooner?</div>
                {contactEmail ? <a className="contact-success-link" href={`mailto:${contactEmail}`}>{contactEmail}</a> : null}
                {contactPhone ? <a className="contact-success-link" href={phoneHref}>{phoneText}</a> : null}
              </div>
            )}
            <div className="contact-success-actions">
              <button type="button" className="contact-success-btn" onClick={() => navigate("/")}>Back to Home</button>
              <button type="button" className="contact-success-btn contact-success-btn--secondary" onClick={() => navigate("/shop")}>Browse the Shop</button>
            </div>
          </div>
        </section>
      </main>
    );
  }

  // ── Form ──
  return (
    <main className="contact-page">
      <SEO
        title={isCustomize ? `Customize Your Order — ${site.name}` : undefined}
        description={isCustomize ? "Customize a 3D printed item from Nashville3DPrints. Tell us your changes and we'll get started." : undefined}
      />

      <header className="contact-hero">
        <div className={`contact-mode-pill contact-mode-pill--${isCustomize ? "customize" : "quote"}`}>
          {isCustomize ? "✏️ Customizing an item" : "📐 Free quote — no obligation"}
        </div>
        <h1 className="contact-title">{isCustomize ? "Customize Your Order" : "Request a Quote"}</h1>
        <p className="contact-subtitle">
          {isCustomize
            ? "Tell us what to change — color, size, quantity — and we'll confirm the price before we start."
            : "Tell us what you need. We'll reply with a price within 24–72 hours. You don't need to know anything about 3D printing."}
        </p>
      </header>

      <section className="contact-shell">
        {ref.hasRef && (
          <aside className="contact-ref" aria-label="Item you're customizing">
            <div className="contact-ref-row">
              {ref.refSrc ? (
                <button type="button" className="contact-ref-thumb" onClick={() => setRefExpanded((v) => !v)} aria-label={refExpanded ? "Hide photo" : "View photo"}>
                  <OptimizedImage src={ref.refSrc} variant="thumb" alt={ref.refName || "Reference"} loading="lazy" />
                </button>
              ) : (
                <div className="contact-ref-thumb contact-ref-thumb--empty" aria-hidden="true" />
              )}
              <div className="contact-ref-controls">
                {ref.refSrc && (
                  <button type="button" className="contact-ref-toggle" onClick={() => setRefExpanded((v) => !v)}>
                    {refExpanded ? "Minimize" : "Expand"}
                  </button>
                )}
                <QtyStepper value={form.quantity} onChange={(v) => setField("quantity", v)} max={99} />
                <button type="button" className="contact-ref-remove contact-ref-remove--danger" aria-label="Remove item and ask for a general quote" onClick={clearReference}>×</button>
              </div>
            </div>
            {ref.refSrc && refExpanded && (
              <div className="contact-ref-expanded">
                <OptimizedImage src={ref.refSrc} alt={ref.refName || "Reference"} loading="lazy" />
              </div>
            )}
            <div className="contact-ref-note">
              <div className="contact-ref-note-title">{ref.refName || "Referenced item"}</div>
            </div>
          </aside>
        )}

        <form className="contact-form qf" onSubmit={onSubmit} noValidate aria-label={isCustomize ? "Order request form" : "Quote request form"}>
          {/* 1 — The project */}
          {isCustomize ? (
            <Section n="1" title="Your changes" sub="Leave blank if you want it exactly as shown.">
              <label className="contact-field">
                <span className="contact-label">What should we change?</span>
                <textarea
                  rows={4}
                  value={form.message}
                  onChange={(e) => setField("message", e.target.value)}
                  placeholder="e.g. Make it in blue, about 20% bigger, with my initials on the front."
                />
              </label>
              <div className="qf-row">
                <label className="contact-field">
                  <span className="contact-label">Color</span>
                  <input value={form.color} onChange={(e) => setField("color", e.target.value)} placeholder="As shown" maxLength={120} />
                </label>
                <label className="contact-field">
                  <span className="contact-label">Needed by <span className="qf-opt">(optional)</span></span>
                  <input type="date" min={localToday()} value={form.deadline} onChange={(e) => setField("deadline", e.target.value)} />
                </label>
              </div>
              <div className="contact-field">
                <span className="contact-label">Photo or file <span className="qf-opt">(optional)</span></span>
                <FileDrop files={files} onChange={setFiles} problem={fileProblem} compact label="Add a photo or sketch" disabled={sending} />
              </div>
            </Section>
          ) : (
            <Section n="1" title="Your project">
              <div className="contact-field">
                <span className="contact-label">What is it? <span className="qf-opt">(optional)</span></span>
                <ChoiceGroup name="What is it?" options={PURPOSES} value={form.purpose} onChange={(v) => setField("purpose", v)} columns="3" />
              </div>

              <div className="contact-field">
                <span className="contact-label">What do you have to start with?</span>
                <ChoiceGroup name="Starting point" options={STARTING_POINTS} value={form.startingPoint} onChange={(v) => setField("startingPoint", v)} columns="3" />
                {startHint && <span className="qf-hint">{startHint}</span>}
              </div>

              {form.startingPoint !== "idea" && (
                <div className="contact-field">
                  <span className="contact-label">
                    {form.startingPoint === "photos" ? "Photos or sketches" : "Files"} <span className="qf-opt">(optional)</span>
                  </span>
                  <FileDrop
                    files={files}
                    onChange={setFiles}
                    problem={fileProblem}
                    label={form.startingPoint === "photos" ? "Drop photos here" : "Drop your 3D files or photos here"}
                    disabled={sending}
                  />
                </div>
              )}

              <label className="contact-field">
                <span className="contact-label">Describe it</span>
                <textarea
                  rows={6}
                  value={form.message}
                  onChange={(e) => setField("message", e.target.value)}
                  placeholder={
                    form.purpose === "replacement"
                      ? "What does the part do, what broke, and what is it from (brand/model)? Measurements help a lot."
                      : "What is it, roughly how big, and anything it needs to fit or attach to."
                  }
                  aria-invalid={touched && form.message.trim().length < 10}
                />
                {form.message.trim().length > 0 && form.message.trim().length < 10 && (
                  <span className="qf-hint">A little more detail please — at least 10 characters.</span>
                )}
              </label>
            </Section>
          )}

          {/* 2 — Details */}
          <Section n="2" title={isCustomize ? "How it'll be used" : "Details"} sub={isCustomize ? "Optional — helps us pick the right material." : "All optional — skip anything you're unsure about."}>
            {!isCustomize && (
              <div className="qf-row qf-row--3">
                <div className="contact-field">
                  <span className="contact-label">Quantity</span>
                  <QtyStepper value={form.quantity} onChange={(v) => setField("quantity", v)} />
                </div>
                <label className="contact-field">
                  <span className="contact-label">Approximate size</span>
                  <input value={form.size} onChange={(e) => setField("size", e.target.value)} placeholder="e.g. 4 × 2 × 1 in" maxLength={120} />
                </label>
                <label className="contact-field">
                  <span className="contact-label">Color</span>
                  <input value={form.color} onChange={(e) => setField("color", e.target.value)} placeholder="e.g. black, or match a photo" maxLength={120} />
                </label>
              </div>
            )}

            <div className="contact-field">
              <span className="contact-label">How will it be used?</span>
              <ChoiceGroup name="How will it be used?" options={USES} value={form.use} onChange={(v) => setField("use", v)} columns="auto" />
              {useHint && <span className="qf-hint">{useHint}</span>}
            </div>

            {!isCustomize && (
              <label className="contact-field qf-narrow">
                <span className="contact-label">Needed by</span>
                <input type="date" min={localToday()} value={form.deadline} onChange={(e) => setField("deadline", e.target.value)} />
                <span className="qf-hint">Rush jobs may cost more — we'll tell you first.</span>
              </label>
            )}

            <button type="button" className="contact-adv-toggle" onClick={() => setSettingsOpen((v) => !v)} aria-expanded={settingsOpen}>
              I know my print settings {settingsOpen ? "▴" : "▾"}
            </button>
            {settingsOpen && (
              <div className="qf-row qf-row--3">
                <label className="contact-field">
                  <span className="contact-label">Material</span>
                  <select value={form.material} onChange={(e) => setField("material", e.target.value)}>
                    <option value="">Your pick</option>
                    {MATERIALS.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </label>
                <label className="contact-field">
                  <span className="contact-label">Infill</span>
                  <select value={form.strength} onChange={(e) => setField("strength", e.target.value)}>
                    <option value="">Your pick</option>
                    {STRENGTHS.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </label>
                <label className="contact-field">
                  <span className="contact-label">Layer height</span>
                  <select value={form.quality} onChange={(e) => setField("quality", e.target.value)}>
                    <option value="">Your pick</option>
                    {QUALITIES.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </label>
              </div>
            )}
          </Section>

          {/* 3 — Contact */}
          <Section n="3" title="How to reach you">
            <div className="qf-row">
              <label className="contact-field">
                <span className="contact-label">Name</span>
                <input value={form.name} onChange={(e) => setField("name", e.target.value)} autoComplete="name" placeholder="Jane Doe" aria-invalid={touched && form.name.trim().length < 2} />
              </label>
              <label className="contact-field">
                <span className="contact-label">Email</span>
                <input value={form.email} onChange={(e) => setField("email", e.target.value)} type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={touched && !isValidEmail(form.email)} />
              </label>
              <label className="contact-field">
                <span className="contact-label">Phone <span className="qf-opt">(optional)</span></span>
                <input value={form.phone} onChange={(e) => setField("phone", e.target.value)} type="tel" autoComplete="tel" placeholder="(615) 555-0123" />
              </label>
              <label className="contact-field">
                <span className="contact-label">Best way to reach you</span>
                <select value={form.preferredContact} onChange={(e) => setField("preferredContact", e.target.value)}>
                  <option value="email">Email</option>
                  <option value="phone">Phone or text</option>
                </select>
              </label>
            </div>
          </Section>

          {/* Honeypot */}
          <label className="contact-hp" aria-hidden="true">
            Company
            <input value={form.company} onChange={(e) => setField("company", e.target.value)} tabIndex={-1} autoComplete="off" />
          </label>

          {!isCustomize && (
            <p className="contact-shop-nudge">
              Looking for something ready to buy? <Link to="/shop">Browse the shop</Link> for fixed-price items.
            </p>
          )}

          <div className="contact-actions">
            {!TURNSTILE_SITE_KEY ? (
              <div className="contact-status contact-status--error" role="alert">Missing REACT_APP_TURNSTILE_SITE_KEY in frontend .env</div>
            ) : (
              <div className="contact-turnstile" aria-label="Spam check">
                <div ref={turnstileElRef} />
              </div>
            )}
            {turnstileError && <div className="contact-status contact-status--error" role="alert">{turnstileError} — please reload the page.</div>}

            {missing.length > 0 && (touched || missing.length <= 2) && (
              <div className={`qf-missing${touched ? " is-touched" : ""}`} role={touched ? "alert" : "status"}>
                To send, add {missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`}.
              </div>
            )}

            <button className="contact-submit" type="submit" disabled={sending} aria-disabled={!ready}>
              {sending ? status.message : isCustomize ? "Send Order Request" : "Get My Quote"}
            </button>

            {sending && progress !== null && (
              <div className="qf-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <div className="qf-progress-bar" style={{ width: `${Math.round(progress * 100)}%` }} />
                <span className="qf-progress-text">
                  {Math.round(progress * 100)}% of {fmtSize(files.reduce((s, f) => s + f.size, 0))}
                </span>
              </div>
            )}

            {status.state === "error" && status.message && (
              <div className="contact-status contact-status--error" role="alert">{status.message}</div>
            )}
          </div>
        </form>
      </section>
    </main>
  );
}

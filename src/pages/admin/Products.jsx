// src/pages/admin/Products.jsx — add / edit / hide products
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAdminApi, fmtMoney } from "./Admin";
import OptimizedImage from "../../components/OptimizedImage";
import StockLabel from "../../components/StockLabel";
import { useShopData } from "../../context/ShopContext";

const BADGES = ["", "New", "Best Seller", "Limited", "Sale"];
const HOLIDAYS = ["valentines", "stpatricks", "easter", "mothersday", "fathersday", "4thofjuly", "halloween", "thanksgiving", "christmas", "newyears"];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

// Resize a photo in the browser (keeps the server simple and uploads small).
async function resizeImage(file, maxSize) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const toBlob = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  let blob = await toBlob("image/webp", 0.82);
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.85); // Safari
  return blob;
}

const EMPTY = {
  id: "", title: "", description: "", price: "", category: "", tags: "", badge: "",
  featured: false, active: true, stock: "", holidays: [], photos: [], sortOrder: 0,
};

function ProductEditor({ productId, categories, onSaved }) {
  const { call } = useAdminApi();
  const navigate = useNavigate();
  const isNew = productId === "new";
  const [p, setP] = useState(EMPTY);
  const [idTouched, setIdTouched] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isNew) return;
    call("/products").then(({ products }) => {
      const found = products.find((x) => x.id === productId);
      if (!found) return setError("Product not found");
      setP({ ...found, price: found.price.toFixed(2), stock: found.stock ?? "", tags: found.tags.join(", ") });
      setLoading(false);
    });
  }, [call, isNew, productId]);

  const set = (k, v) => setP((prev) => ({ ...prev, [k]: v }));

  const upload = async (files) => {
    setError("");
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      setUploading((n) => n + 1);
      try {
        const [full, thumb] = await Promise.all([resizeImage(file, 1600), resizeImage(file, 800)]);
        const ext = full.type === "image/webp" ? "webp" : "jpg";
        const fd = new FormData();
        fd.append("full", full, `full.${ext}`);
        fd.append("thumb", thumb, `thumb.${ext}`);
        const { src } = await call("/media", { method: "POST", body: fd });
        setP((prev) => ({ ...prev, photos: [...prev.photos, { src, label: "" }] }));
      } catch (e) {
        setError(`Couldn't upload ${file.name}: ${e.message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const movePhoto = (i, dir) => {
    setP((prev) => {
      const photos = [...prev.photos];
      const j = i + dir;
      if (j < 0 || j >= photos.length) return prev;
      [photos[i], photos[j]] = [photos[j], photos[i]];
      return { ...prev, photos };
    });
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = { ...p, featured: !!p.featured, active: !!p.active };
      if (isNew) await call("/products", { method: "POST", body });
      else await call(`/products/${productId}`, { method: "PUT", body });
      onSaved();
      navigate("/admin/products");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete “${p.title}” permanently? (To hide it temporarily, untick “Visible in shop” instead.)`)) return;
    await call(`/products/${productId}`, { method: "DELETE" });
    onSaved();
    navigate("/admin/products");
  };

  if (loading) return <div className="adm-panel">{error || "Loading…"}</div>;

  return (
    <form className="adm-panel adm-editor" onSubmit={save}>
      <div className="adm-panel-head">
        <h2>{isNew ? "New product" : `Edit: ${p.title}`}</h2>
        <Link to="/admin/products" className="adm-close" aria-label="Close">✕</Link>
      </div>

      <label className="adm-field">
        Title *
        <input value={p.title} required onChange={(e) => { set("title", e.target.value); if (isNew && !idTouched) set("id", slugify(e.target.value)); }} />
      </label>

      <label className="adm-field">
        URL name {isNew ? "*" : "(can't change)"}
        <div className="adm-prefix"><span>/shop/</span>
          <input value={p.id} disabled={!isNew} required pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={(e) => { setIdTouched(true); set("id", slugify(e.target.value)); }} />
        </div>
      </label>

      <label className="adm-field">
        Description
        <textarea rows={3} value={p.description} onChange={(e) => set("description", e.target.value)} />
      </label>

      <div className="adm-grid3">
        <label className="adm-field">
          Price ($) *
          <input type="number" min="0.5" step="0.01" required value={p.price} onChange={(e) => set("price", e.target.value)} />
        </label>
        <label className="adm-field">
          Stock
          <input type="number" min="0" step="1" value={p.stock} placeholder="Made to order" onChange={(e) => set("stock", e.target.value)} />
          <small>Blank = made to order (no limit). 0 = sold out.</small>
        </label>
        <label className="adm-field">
          Badge
          <select value={p.badge || ""} onChange={(e) => set("badge", e.target.value)}>
            {BADGES.map((b) => <option key={b} value={b}>{b || "None"}</option>)}
          </select>
        </label>
      </div>

      <div className="adm-grid2">
        <label className="adm-field">
          Category
          <input list="adm-cats" value={p.category} onChange={(e) => set("category", e.target.value)} />
          <datalist id="adm-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="adm-field">
          Tags (comma separated)
          <input value={p.tags} onChange={(e) => set("tags", e.target.value)} placeholder="Nintendo, Storage, Retro" />
        </label>
      </div>

      <h3>Photos *</h3>
      <div className="adm-photos">
        {p.photos.map((ph, i) => (
          <div key={ph.src} className="adm-photo">
            <OptimizedImage src={ph.src} variant="thumb" alt="" />
            <input placeholder="Label (e.g. Red)" value={ph.label} onChange={(e) => setP((prev) => ({ ...prev, photos: prev.photos.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))} />
            <div className="adm-photo-actions">
              <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Move left">◀</button>
              <button type="button" onClick={() => setP((prev) => ({ ...prev, photos: prev.photos.filter((_, j) => j !== i) }))} aria-label="Remove photo">🗑</button>
              <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === p.photos.length - 1} aria-label="Move right">▶</button>
            </div>
            {i === 0 && <span className="adm-photo-main">Main</span>}
          </div>
        ))}
        <label className="adm-photo adm-photo--add">
          <input type="file" accept="image/*" multiple onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} />
          {uploading ? `Uploading ${uploading}…` : "+ Add photos"}
        </label>
      </div>

      <h3>Visibility</h3>
      <label className="adm-check"><input type="checkbox" checked={!!p.active} onChange={(e) => set("active", e.target.checked)} /> Visible in shop</label>
      <label className="adm-check"><input type="checkbox" checked={!!p.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured (shown first and on the home page)</label>
      <label className="adm-field adm-field--inline">
        Sort order
        <input type="number" value={p.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
        <small>Lower numbers show first.</small>
      </label>
      <details className="adm-details">
        <summary>Seasonal: only show around holidays ({p.holidays.length ? p.holidays.join(", ") : "always shown"})</summary>
        <div className="adm-holidays">
          {HOLIDAYS.map((h) => (
            <label key={h} className="adm-check">
              <input type="checkbox" checked={p.holidays.includes(h)} onChange={(e) => set("holidays", e.target.checked ? [...p.holidays, h] : p.holidays.filter((x) => x !== h))} />
              {h}
            </label>
          ))}
        </div>
        <small>Seasonal items appear 3 weeks before the holiday and hide the day after.</small>
      </details>

      {error && <p className="adm-error">{error}</p>}
      <div className="adm-row adm-row--end">
        {!isNew && <button type="button" className="adm-btn adm-btn--danger" onClick={remove}>Delete</button>}
        <button className="adm-btn adm-btn--primary" disabled={saving || uploading > 0}>{saving ? "Saving…" : "Save product"}</button>
      </div>
    </form>
  );
}

export default function Products() {
  const { call, refreshSummary } = useAdminApi();
  const { reload: reloadShop } = useShopData();
  const { id } = useParams();
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    call("/products").then((d) => setProducts(d.products)).catch((e) => setError(e.message));
  }, [call]);
  useEffect(load, [load]);

  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();

  return (
    <div className={`adm-split${id ? " has-detail" : ""}`}>
      <section className="adm-list">
        <div className="adm-toolbar">
          <Link to="/admin/products/new" className="adm-btn adm-btn--primary">+ New product</Link>
        </div>
        {error && <p className="adm-error">{error}</p>}
        <ul className="adm-items">
          {products.map((p) => (
            <li key={p.id}>
              <Link to={`/admin/products/${p.id}`} className={`adm-product-row${p.id === id ? " is-active" : ""}${!p.active ? " is-hidden" : ""}`}>
                <OptimizedImage src={p.photos?.[0]?.src} variant="thumb" alt="" />
                <div>
                  <div className="adm-item-top">
                    <strong>{p.title}</strong>
                    <span>{fmtMoney(p.priceCents)}</span>
                  </div>
                  <div className="adm-item-meta">
                    <StockLabel stock={p.stock} /> {!p.active && <span className="adm-pill">hidden</span>} {p.featured && "★"} {p.holidays.length > 0 && "🎄"}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {id && <ProductEditor key={id} productId={id} categories={categories} onSaved={() => { load(); refreshSummary(); reloadShop(); }} />}
    </div>
  );
}

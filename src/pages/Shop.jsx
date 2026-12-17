import { useEffect, useMemo } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import SEO from "../components/SEO";
import ProductCard from "../components/ProductCard";
import ProductModal from "../components/ProductModal";
import useShopProducts from "../hooks/useShopProducts";
import { useCart } from "../context/CartContext";
import { productJsonLd } from "../config/Seo";
import config from "../config";
import "../css/Shop.css";

const DESC_LINES = { mobile: 0, tablet: 2, desktop: 4 };
const COLUMNS = { mobile: 2, tablet: 3, desktop: 4 };

export function toSlug(str = "") {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export default function Shop() {
  const { products, loading, error, checkoutEnabled } = useShopProducts();
  const { productId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const cart = useCart();

  const category = searchParams.get("category") || "";
  const legacyItem = searchParams.get("item");

  // ?cart=open (Stripe "back" button) opens the cart
  useEffect(() => {
    if (searchParams.get("cart") === "open") {
      cart.open();
      const next = new URLSearchParams(searchParams);
      next.delete("cart");
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const counts = {};
    for (const p of products) if (p.category) counts[p.category] = (counts[p.category] || 0) + 1;
    return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));
  }, [products]);

  const visible = category ? products.filter((p) => p.category === category) : products;
  const openProduct = productId ? products.find((p) => p.id === productId) : null;
  const notFound = !loading && productId && !openProduct;

  // Old share links: /shop?item=title-slug  ->  /shop/<id>
  if (legacyItem && !loading) {
    const match = products.find((p) => toSlug(p.title) === toSlug(legacyItem) || p.id === legacyItem);
    return <Navigate to={match ? `/shop/${match.id}` : "/shop"} replace />;
  }

  const setCategory = (c) => {
    const next = new URLSearchParams(searchParams);
    if (c) next.set("category", c);
    else next.delete("category");
    setSearchParams(next);
  };

  const gridStyle = {
    "--shop-cols-mobile": COLUMNS.mobile,
    "--shop-cols-tablet": COLUMNS.tablet,
    "--shop-cols-desktop": COLUMNS.desktop,
  };

  return (
    <main className="shop-page">
      <SEO
        title={openProduct ? `${openProduct.title} — ${config.site.name}` : category ? `${category} — Shop — ${config.site.name}` : undefined}
        description={openProduct ? openProduct.description : undefined}
        image={openProduct?.photos?.[0]?.src}
        noindex={!!notFound}
        extraJsonLd={openProduct ? productJsonLd(openProduct) : null}
      />
      <header className="page-head">
        <h1 className="page-title">Ready-made prints</h1>
        <p className="page-lede">
          Every piece is printed in Nashville when you order it. Want a different color or size?{" "}
          <Link to="/order">Ask for a custom one.</Link>
        </p>
      </header>

      {notFound && (
        <div className="shop-not-found">
          <span>That item wasn't found — it may have sold out or been removed.</span>
          <button onClick={() => navigate("/shop", { replace: true })}>✕</button>
        </div>
      )}

      {categories.length > 1 && (
        <nav className="shop-cats" aria-label="Shop categories">
          <button className={`shop-cat${!category ? " is-active" : ""}`} onClick={() => setCategory("")}>
            All <span>{products.length}</span>
          </button>
          {categories.map(([c, n]) => (
            <button key={c} className={`shop-cat${category === c ? " is-active" : ""}`} onClick={() => setCategory(c)}>
              {c} <span>{n}</span>
            </button>
          ))}
        </nav>
      )}

      <section className="shop-grid-wrap">
        {loading ? (
          <div className="shop-grid" style={gridStyle} aria-busy="true">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="shop-skeleton" />)}
          </div>
        ) : error ? (
          <p className="shop-empty">{error}</p>
        ) : visible.length === 0 ? (
          <p className="shop-empty">No products available right now. Check back soon!</p>
        ) : (
          <div className="shop-grid" style={gridStyle}>
            {visible.map((product, i) => (
              <ProductCard key={product.id} product={product} descLines={DESC_LINES} checkoutEnabled={checkoutEnabled} priority={i < 4} />
            ))}
          </div>
        )}
      </section>

      <section className="shop-cta">
        <div className="shop-cta-inner">
          <h2 className="shop-cta-title">Don't see what you need?</h2>
          <p className="shop-cta-sub">
            We print custom parts, prototypes, and one-of-a-kind pieces. Describe what you need and we'll make it.
          </p>
          <Link className="shop-cta-btn" to="/order">Get a quote</Link>
        </div>
      </section>

      {openProduct && (
        <ProductModal
          key={openProduct.id}
          product={openProduct}
          checkoutEnabled={checkoutEnabled}
          onClose={() => navigate({ pathname: "/shop", search: category ? `?category=${encodeURIComponent(category)}` : "" })}
        />
      )}
    </main>
  );
}

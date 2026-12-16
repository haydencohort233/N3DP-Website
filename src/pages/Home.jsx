// src/pages/Home.jsx
// ---------------------------------------------------------------------------
// Shop section config — tweak these constants to control display:
//   HOME_LIMIT      — max products shown on home page
//   HOME_DESC_LINES — description line clamp per breakpoint
//   HOME_COLUMNS    — grid columns per breakpoint
// ---------------------------------------------------------------------------
import { useCallback, useMemo } from "react";
import { Link, NavLink } from "react-router-dom";
import SEO from "../components/SEO";
import config from "../config";
import PhotoGallery from "../components/PhotoGallery";
import ProductCard from "../components/ProductCard";
import useShopProducts from "../hooks/useShopProducts";
import { useShopData } from "../context/ShopContext";
import "../css/Home.css";

const HOME_LIMIT      = 4;
const HOME_DESC_LINES = { mobile: 0, tablet: 1, desktop: 2 };
const HOME_COLUMNS    = { mobile: 2, tablet: 2, desktop: 4 };

// The three steps of a custom order (a real sequence, so they're numbered)
const STEPS = [
  { title: "Tell us what you need", text: "Send a 3D file, a photo of the broken part, or just describe the idea. It takes about two minutes." },
  { title: "Get a price", text: "We reply within 24–72 hours with a price and a timeline. No obligation." },
  { title: "We print it", text: "Approve the price and we start printing, then ship it to you." },
];

// Words that don't tell two item names apart
const STOP = new Set(["the", "a", "an", "and", "of", "for", "with", "3d", "printed", "holder", "container", "display", "stand", "case"]);
const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w));

export default function Home() {
  const { site } = config;
  const { products: featuredProducts, checkoutEnabled } = useShopProducts({ limit: HOME_LIMIT });

  // Gallery items that are already for sale above share most of their name with a product
  const { products: allProducts } = useShopData();
  const productWords = useMemo(() => allProducts.map((p) => new Set(words(p.title))), [allProducts]);
  const inShop = useCallback(
    (item) => {
      const w = words(item.title);
      return productWords.some((set) => w.filter((x) => set.has(x)).length >= 2);
    },
    [productWords]
  );

  const gridStyle = {
    "--home-cols-mobile":  HOME_COLUMNS.mobile,
    "--home-cols-tablet":  HOME_COLUMNS.tablet,
    "--home-cols-desktop": HOME_COLUMNS.desktop,
  };

  return (
    <main className="home" id="about">
      <SEO />

      {/* ── Shop Section ── */}
      {featuredProducts.length > 0 && (
        <section className="home-shop">
          <div className="home-section-head">
            <div>
              <h2 className="home-section-title">Shop</h2>
              <p className="home-section-sub">Ready to order — fixed prices</p>
            </div>
            <NavLink className="home-viewall" to="/shop">
              View all →
            </NavLink>
          </div>

          <div className="home-products-grid" style={gridStyle}>
            {featuredProducts.map((product, i) => (
              <ProductCard
                key={product.id}
                priority={i < 4}
                product={product}
                descLines={HOME_DESC_LINES}
                checkoutEnabled={checkoutEnabled}
              />
            ))}
          </div>
        </section>
      )}

      {/* ── How it works ── */}
      <section className="home-how" aria-labelledby="home-how-title">
        <h2 id="home-how-title" className="home-section-title">How a custom print works</h2>
        <ol className="home-how-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="home-how-step">
              <span className="home-how-num" aria-hidden="true">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
        <Link to="/order" className="btn btn-primary home-how-cta">Start a quote</Link>
      </section>

      {/* ── Gallery Section (skips items already for sale above) ── */}
      <section className="home-gallery">
        <PhotoGallery
          title="More of our work"
          subtitle="Custom one-offs and past projects"
          exclude={inShop}
          sort="newest"
          rows={2}
          showViewAll
          viewAllTo="/gallery"
          viewAllLabel="View More"
          enableLightbox
        />
      </section>
    </main>
  );
}
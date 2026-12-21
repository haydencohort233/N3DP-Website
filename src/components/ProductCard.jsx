// src/components/ProductCard.jsx
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";
import StockLabel from "./StockLabel";
import OptimizedImage from "./OptimizedImage";
import "../css/ProductCard.css";

const DEFAULT_DESC_LINES = { mobile: 0, tablet: 2, desktop: 3 };

// Cards show one whole sentence; the full description is in the product popup
function firstSentence(text = "") {
  const m = String(text).match(/^.+?[.!?](?=\s|$)/);
  return m ? m[0] : text;
}

export default function ProductCard({ product, descLines = DEFAULT_DESC_LINES, checkoutEnabled = true, priority = false }) {
  const navigate = useNavigate();
  const { add, quantityOf } = useCart();
  const { id, title, description, price, badge, stock } = product;
  const src = product.photos?.[0]?.src;
  const soldOut = stock === 0;
  const inCart = quantityOf(id);
  const atMax = stock != null && inCart >= stock;
  const lines = { ...DEFAULT_DESC_LINES, ...descLines };
  const descStyle = {
    "--desc-lines-tablet": String(lines.tablet),
    "--desc-lines-desktop": String(lines.desktop),
  };

  return (
    <article className={`pc${soldOut ? " pc--oos" : ""}`}>
      <Link to={`/shop/${id}`} className="pc-link" aria-label={`View details for ${title}`}>
        <div className="pc-img-wrap">
          <OptimizedImage src={src} variant="thumb" alt={title} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} className="pc-img" />
          {badge && (
            <span className={`pc-badge pc-badge--${badge.toLowerCase().replace(/\s+/g, "-")}`}>{badge}</span>
          )}
          <div className="pc-price">${price.toFixed(2)}</div>
          {soldOut && <div className="pc-oos-overlay"><span>Sold out</span></div>}
        </div>

        <div className="pc-body pc-body--top">
          <h3 className="pc-title">{title}</h3>
          <StockLabel stock={stock} quiet />
          <p className="pc-desc" style={descStyle}>{firstSentence(description)}</p>
        </div>
      </Link>

      <div className="pc-actions">
        {checkoutEnabled && (
          <button
            className={`pc-btn pc-btn--buy${soldOut || atMax ? " pc-btn--disabled" : ""}`}
            onClick={() => add(id, 1)}
            disabled={soldOut || atMax}
          >
            {soldOut ? "Sold out" : atMax ? "All in cart" : inCart ? `Add another (${inCart} in cart)` : "Add to cart"}
          </button>
        )}
        <button
          className="pc-btn pc-btn--customize"
          onClick={() => navigate(`/order?refId=${encodeURIComponent(id)}`)}
        >
          Customize
        </button>
      </div>
    </article>
  );
}

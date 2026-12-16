// src/components/ProductModal.jsx — product details (price, stock, qty, Add to Cart)
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import GalleryModal from "./GalleryModal";
import StockLabel from "./StockLabel";
import { useCart, formatMoney } from "../context/CartContext";

export default function ProductModal({ product, onClose, checkoutEnabled }) {
  const navigate = useNavigate();
  const { add, quantityOf, shippingNote, freeShippingOverCents } = useCart();
  const [qty, setQty] = useState(1);

  const inCart = quantityOf(product.id);
  const maxAddable = product.stock == null ? 99 - inCart : Math.max(0, product.stock - inCart);
  const soldOut = product.stock === 0;

  return (
    <GalleryModal
      images={[product]}
      index={0}
      onClose={onClose}
      onIndexChange={() => {}}
      renderDetails={() => (
        <div className="pm-buy-row">
          <span className="pm-price">{formatMoney(product.priceCents)}</span>
          <StockLabel stock={product.stock} />
          {checkoutEnabled && !soldOut && maxAddable > 0 && (
            <label className="pm-qty">
              Qty
              <select value={qty} onChange={(e) => setQty(Number(e.target.value))}>
                {Array.from({ length: Math.min(maxAddable, 10) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      renderPrimary={() =>
        checkoutEnabled ? (
          <button
            className={`pm-btn pm-btn--buy${soldOut || maxAddable <= 0 ? " pm-btn--disabled" : ""}`}
            disabled={soldOut || maxAddable <= 0}
            onClick={() => {
              add(product.id, Math.min(qty, maxAddable));
              setQty(1);
            }}
          >
            {soldOut ? "Sold Out" : maxAddable <= 0 ? "All in Cart" : "Add to Cart"}
          </button>
        ) : (
          <button className="pm-btn pm-btn--buy" onClick={() => navigate(`/order?refId=${encodeURIComponent(product.id)}`)}>
            Order This
          </button>
        )
      }
      note={
        <p className="pm-note">
          {shippingNote}
          {freeShippingOverCents > 0 && ` Free shipping on orders over ${formatMoney(freeShippingOverCents)}.`}{" "}
          <a className="pm-note-link" href={`/order?refId=${encodeURIComponent(product.id)}`}>
            Want it in a different color or size?
          </a>
        </p>
      }
    />
  );
}

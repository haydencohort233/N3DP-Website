// src/components/CartDrawer.jsx — slide-out cart + Stripe checkout
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useCart, formatMoney } from "../context/CartContext";
import { useShopData } from "../context/ShopContext";
import { api } from "../config/api";
import OptimizedImage from "./OptimizedImage";
import "../css/Cart.css";

export default function CartDrawer() {
  const cart = useCart();
  const { checkoutEnabled, reload } = useShopData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!cart.isOpen) return;
    setError("");
    const onKey = (e) => e.key === "Escape" && cart.close();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.isOpen]);

  // Coming back from Stripe with the browser's Back button restores this page from memory,
  // still showing "Opening secure checkout…". Reset it.
  useEffect(() => {
    const onShow = (e) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  if (!cart.isOpen) return null;

  const toFree = cart.freeShippingOverCents > 0 ? cart.freeShippingOverCents - cart.subtotalCents : 0;

  const checkout = async () => {
    setBusy(true);
    setError("");
    try {
      const { url } = await api("/api/checkout", {
        method: "POST",
        body: { items: cart.lines.map((l) => ({ id: l.id, qty: l.qty })), pickup: cart.pickup },
      });
      window.location.href = url; // Stripe Checkout
    } catch (e) {
      setError(e.message);
      if (e.status === 409) reload(); // stock changed — refresh numbers
      setBusy(false);
    }
  };

  return (
    <div className="cart-overlay" onMouseDown={(e) => e.target === e.currentTarget && cart.close()}>
      <aside className="cart" role="dialog" aria-modal="true" aria-label="Shopping cart">
        <header className="cart-head">
          <h2>Your Cart</h2>
          <button className="cart-close" onClick={cart.close} aria-label="Close cart">✕</button>
        </header>

        {cart.lines.length === 0 ? (
          <div className="cart-empty">
            <p>Your cart is empty.</p>
            <Link to="/shop" className="cart-btn cart-btn--primary" onClick={cart.close}>Browse the Shop</Link>
          </div>
        ) : (
          <>
            <ul className="cart-lines">
              {cart.lines.map((l) => (
                <li key={l.id} className="cart-line">
                  <Link to={`/shop/${l.id}`} onClick={cart.close} className="cart-line-img">
                    <OptimizedImage src={l.product.photos?.[0]?.src} variant="thumb" alt="" />
                  </Link>
                  <div className="cart-line-info">
                    <Link to={`/shop/${l.id}`} onClick={cart.close} className="cart-line-title">{l.product.title}</Link>
                    <span className="cart-line-price">{formatMoney(l.product.priceCents)} each</span>
                    <div className="cart-qty">
                      <button onClick={() => cart.setQty(l.id, l.qty - 1)} aria-label={`Remove one ${l.product.title}`}>−</button>
                      <span aria-live="polite">{l.qty}</span>
                      <button onClick={() => cart.setQty(l.id, l.qty + 1)} disabled={l.qty >= l.max} aria-label={`Add one ${l.product.title}`}>+</button>
                      <button className="cart-remove" onClick={() => cart.remove(l.id)}>Remove</button>
                    </div>
                    {l.max !== 99 && l.qty >= l.max && <span className="cart-line-limit">Max available</span>}
                  </div>
                  <span className="cart-line-total">{formatMoney(l.lineCents)}</span>
                </li>
              ))}
            </ul>

            <footer className="cart-foot">
              <fieldset className="cart-delivery">
                <legend>Delivery</legend>
                <label>
                  <input type="radio" name="delivery" checked={!cart.pickup} onChange={() => cart.setPickup(false)} />
                  Ship it
                </label>
                <label>
                  <input type="radio" name="delivery" checked={cart.pickup} onChange={() => cart.setPickup(true)} />
                  Pick up in Nashville (free)
                </label>
              </fieldset>
              {!cart.pickup && toFree > 0 && (
                <p className="cart-free-hint">Add {formatMoney(toFree)} more for free shipping!</p>
              )}
              <dl className="cart-sums">
                <dt>Subtotal</dt><dd>{formatMoney(cart.subtotalCents)}</dd>
                <dt>{cart.pickup ? "Pickup" : "Shipping"}</dt><dd>{cart.shippingCents === 0 ? "Free" : formatMoney(cart.shippingCents)}</dd>
                <dt className="cart-total">Total</dt><dd className="cart-total">{formatMoney(cart.totalCents)}</dd>
              </dl>
              {cart.pickup
                ? <p className="cart-note">We'll email you when it's ready and send the pickup details.</p>
                : cart.shippingNote && <p className="cart-note">{cart.shippingNote}</p>}
              {error && <p className="cart-error" role="alert">{error}</p>}
              {checkoutEnabled ? (
                <button className="cart-btn cart-btn--primary" onClick={checkout} disabled={busy}>
                  {busy ? "Opening secure checkout…" : "Checkout"}
                </button>
              ) : (
                <p className="cart-error">Online checkout is temporarily unavailable. <Link to="/order" onClick={cart.close}>Request an order</Link> instead.</p>
              )}
              <p className="cart-secure">🔒 Secure payment by Stripe</p>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}

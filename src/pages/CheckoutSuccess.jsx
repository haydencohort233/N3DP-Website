// src/pages/CheckoutSuccess.jsx — Stripe sends customers here after paying
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SEO from "../components/SEO";
import { api } from "../config/api";
import { useCart, formatMoney } from "../context/CartContext";
import { useShopData } from "../context/ShopContext";
import config from "../config";
import "../css/Cart.css";

export default function CheckoutSuccess() {
  const [params] = useSearchParams();
  const sessionId = params.get("session_id") || "";
  const { clear } = useCart();
  const { reload } = useShopData();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!sessionId) return;
    clear();
    reload(); // refresh stock counts
    let tries = 0;
    let timer;
    // The payment webhook can arrive a few seconds after the redirect — poll briefly.
    const load = async () => {
      try {
        const { order } = await api(`/api/checkout/session/${encodeURIComponent(sessionId)}`);
        setOrder(order);
        if (order.status === "pending" && ++tries < 8) timer = setTimeout(load, 1500);
      } catch {
        setError("We couldn't look up your order, but if you were charged it went through — check your email for the Stripe receipt.");
      }
    };
    load();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  return (
    <main className="checkout-success">
      <SEO title={`Thank You — ${config.site.name}`} description="Order confirmation." noindex />
      <div className="checkout-card">
        <div className="checkout-icon" aria-hidden="true">✓</div>
        <h1>Thank you for your order!</h1>
        {!sessionId ? (
          <p>No order to show. <Link to="/shop">Back to the shop</Link></p>
        ) : error ? (
          <p className="cart-error">{error}</p>
        ) : !order ? (
          <p>Loading your order…</p>
        ) : (
          <>
            <p>
              {order.status === "paid" || order.status === "shipped"
                ? `Order #${order.id} is confirmed. A receipt is on its way to your email, and we'll let you know when it ${order.pickup ? "is ready for pickup" : "ships"}.`
                : `Order #${order.id} is being confirmed — this usually takes a few seconds. You'll get an email receipt from Stripe.`}
            </p>
            <ul className="checkout-items">
              {order.items.map((i) => (
                <li key={i.id}>
                  <span>{i.qty} × {i.title}</span>
                  <span>{formatMoney(i.price_cents * i.qty)}</span>
                </li>
              ))}
              <li><span>{order.pickup ? "Local pickup" : "Shipping"}</span><span>{order.shippingCents ? formatMoney(order.shippingCents) : "Free"}</span></li>
              <li className="checkout-total"><span>Total</span><span>{formatMoney(order.totalCents)}</span></li>
            </ul>
          </>
        )}
        <p className="checkout-help">
          Questions? Email <a href={`mailto:${config.site.email}`}>{config.site.email}</a>
        </p>
        <Link to="/shop" className="cart-btn cart-btn--primary">Keep Shopping</Link>
      </div>
    </main>
  );
}

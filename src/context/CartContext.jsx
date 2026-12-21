// src/context/CartContext.jsx
// Cart = [{ id, qty }] saved in localStorage. Prices/stock always come from
// the live product list (and are re-checked by the server at checkout).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useShopData } from "./ShopContext";

const KEY = "n3dp-cart-v1";
const CartContext = createContext(null);

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((x) => x && typeof x.id === "string" && Number(x.qty) > 0).map((x) => ({ id: x.id, qty: Math.floor(Number(x.qty)) }))
      : [];
  } catch {
    return [];
  }
}

export function maxQtyFor(product) {
  if (!product) return 0;
  return product.stock == null ? 99 : Math.max(0, product.stock);
}

export function CartProvider({ children }) {
  const { products, shipping, loading } = useShopData();
  const [items, setItems] = useState(readCart);
  const [isOpen, setOpen] = useState(false);
  const [lastAdded, setLastAdded] = useState(null);
  const [pickup, setPickup] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  }, [items]);

  // Keep tabs in sync
  useEffect(() => {
    const onStorage = (e) => { if (e.key === KEY) setItems(readCart()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Join cart with live product data; clamp to stock; drop removed products
  const lines = useMemo(() => {
    if (loading) return [];
    return items
      .map((it) => {
        const product = byId.get(it.id);
        if (!product) return null;
        const max = maxQtyFor(product);
        return { ...it, product, qty: Math.min(it.qty, max), max, lineCents: product.priceCents * Math.min(it.qty, max) };
      })
      .filter((l) => l && l.qty > 0);
  }, [items, byId, loading]);

  const subtotalCents = lines.reduce((s, l) => s + l.lineCents, 0);
  const freeOver = shipping.freeShippingOverCents || 0;
  const shippingCents = lines.length === 0 || pickup ? 0 : freeOver > 0 && subtotalCents >= freeOver ? 0 : shipping.shippingFlatCents || 0;
  const count = lines.reduce((s, l) => s + l.qty, 0);

  const add = useCallback((id, qty = 1) => {
    const product = byId.get(id);
    const max = maxQtyFor(product);
    if (!max) return false;
    setItems((prev) => {
      const existing = prev.find((x) => x.id === id);
      if (existing) return prev.map((x) => (x.id === id ? { ...x, qty: Math.min(max, x.qty + qty) } : x));
      return [...prev, { id, qty: Math.min(max, qty) }];
    });
    setLastAdded({ id, at: Date.now() });
    setOpen(true);
    return true;
  }, [byId]);

  const setQty = useCallback((id, qty) => {
    setItems((prev) =>
      qty <= 0 ? prev.filter((x) => x.id !== id) : prev.map((x) => (x.id === id ? { ...x, qty } : x))
    );
  }, []);

  const remove = useCallback((id) => setItems((prev) => prev.filter((x) => x.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  const value = {
    lines, count, subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents,
    freeShippingOverCents: freeOver, shippingNote: shipping.shippingNote || "",
    pickup, setPickup,
    add, setQty, remove, clear, isOpen, open: () => setOpen(true), close: () => setOpen(false), lastAdded,
    quantityOf: (id) => items.find((x) => x.id === id)?.qty || 0,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

export const formatMoney = (cents) => `$${(cents / 100).toFixed(2)}`;

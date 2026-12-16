// src/context/ShopContext.jsx
// Loads products + shipping settings from the API once and shares them.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../config/api";

const ShopContext = createContext(null);

export function ShopProvider({ children }) {
  const [state, setState] = useState({
    products: [],
    shipping: { shippingFlatCents: 0, freeShippingOverCents: 0, shippingNote: "" },
    checkoutEnabled: false,
    loading: true,
    error: "",
  });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const data = await api("/api/products");
      setState({
        products: data.products || [],
        shipping: data.shipping || {},
        checkoutEnabled: !!data.checkoutEnabled,
        loading: false,
        error: "",
      });
    } catch {
      setState((s) => ({ ...s, loading: false, error: "The shop couldn't load right now. Please refresh in a moment." }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return <ShopContext.Provider value={{ ...state, reload: load }}>{children}</ShopContext.Provider>;
}

export function useShopData() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShopData must be used inside <ShopProvider>");
  return ctx;
}

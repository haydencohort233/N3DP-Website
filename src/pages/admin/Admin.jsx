// src/pages/admin/Admin.jsx — /admin (password protected by the backend)
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { api, apiUrl } from "../../config/api";
import SEO from "../../components/SEO";
import Quotes from "./Quotes";
import Orders from "./Orders";
import Products from "./Products";
import Settings from "./Settings";
import "../../css/Admin.css";

const TOKEN_KEY = "n3dp-admin-token";
const AdminContext = createContext(null);

/** Call the admin API with the saved login; logs out on 401. */
export function useAdminApi() {
  return useContext(AdminContext);
}

function Login({ onLogin }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/api/admin/login", { method: "POST", body: { password } });
      onLogin(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="adm-login" onSubmit={submit}>
      <h1>Admin</h1>
      <label>
        Password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
      </label>
      {error && <p className="adm-error">{error}</p>}
      <button className="adm-btn adm-btn--primary" disabled={busy || !password}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

export default function Admin() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [summary, setSummary] = useState(null);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
  }, []);

  const call = useCallback(async (path, opts = {}) => {
    try {
      return await api(`/api/admin${path}`, { ...opts, token });
    } catch (e) {
      if (e.status === 401) logout();
      throw e;
    }
  }, [token, logout]);

  const refreshSummary = useCallback(() => {
    call("/summary").then(setSummary).catch(() => {});
  }, [call]);

  useEffect(() => {
    if (token) refreshSummary();
  }, [token, refreshSummary]);

  const ctx = { call, token, refreshSummary };

  return (
    <main className="adm">
      <SEO title="Admin — Nashville3DPrints" noindex />
      {!token ? (
        <Login onLogin={(t) => { localStorage.setItem(TOKEN_KEY, t); setToken(t); }} />
      ) : (
        <AdminContext.Provider value={ctx}>
          <header className="adm-head">
            <nav className="adm-tabs">
              <NavLink to="/admin/quotes">Quotes {summary?.newQuotes ? <b>{summary.newQuotes}</b> : null}</NavLink>
              <NavLink to="/admin/orders">Orders {summary?.ordersToShip ? <b>{summary.ordersToShip}</b> : null}</NavLink>
              <NavLink to="/admin/products">Products {summary?.lowStock ? <b className="adm-warn" title="Low stock">{summary.lowStock}</b> : null}</NavLink>
              <NavLink to="/admin/settings">Settings</NavLink>
            </nav>
            <button className="adm-btn adm-btn--ghost" onClick={logout}>Log out</button>
          </header>
          <Routes>
            <Route index element={<Navigate to="quotes" replace />} />
            <Route path="quotes" element={<Quotes />} />
            <Route path="quotes/:id" element={<Quotes />} />
            <Route path="orders" element={<Orders />} />
            <Route path="products" element={<Products />} />
            <Route path="products/:id" element={<Products />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="quotes" replace />} />
          </Routes>
        </AdminContext.Provider>
      )}
    </main>
  );
}

/** Download a file from the admin API (it needs the login token, so a plain link won't do). */
export async function downloadAdminFile(path, token, fallbackName) {
  const res = await fetch(apiUrl(`/api/admin${path}`), { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Download failed");
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
export const fmtMoney = (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
export const prettyStatus = (s) => String(s || "").replace(/_/g, " ");

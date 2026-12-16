export const API_BASE =
  (import.meta.env.REACT_APP_API_BASE || "").replace(/\/+$/, "");

export const apiUrl = (path) => `${API_BASE}${path}`;

/**
 * fetch() wrapper for the backend. Returns parsed JSON or throws an Error
 * whose message is the API's `error` text (safe to show to users).
 */
export async function api(path, { method = "GET", body, token, headers = {} } = {}) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(apiUrl(path), {
    method,
    headers: {
      ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

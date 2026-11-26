// Thin fetch wrapper for the Causix backend. Adds the Firebase ID token when login is enabled.
export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/$/, "");

let tokenProvider = async () => null;
export const setTokenProvider = (fn) => { tokenProvider = fn; };
export const getAuthToken = () => tokenProvider();

async function request(method, path, body) {
  const token = await tokenProvider();
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error(`Cannot reach the Causix backend at ${API_URL}. Is it running? (npm run backend)`), { offline: true });
  }
  const isJson = (res.headers.get("content-type") ?? "").includes("json");
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) throw Object.assign(new Error(data?.error ?? `Request failed (${res.status})`), { status: res.status });
  return data;
}

export const api = {
  get: (p) => request("GET", p),
  post: (p, b) => request("POST", p, b ?? {}),
  put: (p, b) => request("PUT", p, b),
  patch: (p, b) => request("PATCH", p, b),
};

/** Download an authenticated file (report, patch) through the browser. */
export async function download(path, filename) {
  const token = await tokenProvider();
  const res = await fetch(API_URL + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

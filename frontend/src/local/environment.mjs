// The Vercel build selects the lightweight, same-origin hosted API.
export const HOSTED = import.meta.env?.VITE_CAUSIX_HOSTED === '1';

// Use the page's origin in production and development. Vite proxies /api and
// /dose, so phones never try to call a backend on their own localhost.
const origin = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

export const API_URL = origin;
export const API_SCREEN = `${origin}/api`;

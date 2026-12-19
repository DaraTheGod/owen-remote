// The pairing from the QR code: https://site/#pair=<id>.<key>. The part after "#" never reaches the server.
// It is kept on this phone only (localStorage) and removed from the address bar at once.

export type Pair = { id: string; key: string };

const STORE = "owen.pair";
const ID = /^[A-Za-z0-9_-]{22}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;

export function readPair(): Pair | null {
  if (typeof window === "undefined") return null;
  const m = window.location.hash.match(/pair=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/);
  if (m && ID.test(m[1]) && KEY.test(m[2])) {
    const p = { id: m[1], key: m[2] };
    localStorage.setItem(STORE, JSON.stringify(p));
    history.replaceState(null, "", window.location.pathname);
    return p;
  }
  try {
    const p = JSON.parse(localStorage.getItem(STORE) || "null");
    return p && ID.test(p.id) && KEY.test(p.key) ? p : null;
  } catch {
    return null;
  }
}

export function forgetPair(): void {
  localStorage.removeItem(STORE);
}

export const up = (p: Pair) => `owen:${p.id}:up`;
export const down = (p: Pair) => `owen:${p.id}:down`;

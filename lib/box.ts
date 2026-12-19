// Lock and unlock messages with the pairing key (AES-256-GCM), the same way Owen does (owen/remote/box.py).
// "up" = phone -> Owen, "down" = Owen -> phone. Old (> 2 min) and repeated messages are refused.

const MAX_AGE_MS = 120_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64e(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64d(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export type Msg = { t: string; [k: string]: unknown };

export class Box {
  private seen = new Map<string, number>();
  private key: CryptoKey;

  private constructor(key: CryptoKey) {
    this.key = key;
  }

  static async make(keyB64: string): Promise<Box> {
    const raw = b64d(keyB64);
    if (raw.length !== 32) throw new Error("bad key");
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    return new Box(key);
  }

  async lock(msg: Msg, direction: "up" | "down" = "up"): Promise<string> {
    const body = { ...msg, ts: Date.now(), mid: b64e(crypto.getRandomValues(new Uint8Array(9))) };
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: enc.encode(`owen1:${direction}`) },
        this.key,
        enc.encode(JSON.stringify(body)),
      ),
    );
    const out = new Uint8Array(12 + data.length);
    out.set(iv);
    out.set(data, 12);
    return b64e(out);
  }

  async unlock(text: string, direction: "up" | "down" = "down"): Promise<Msg | null> {
    try {
      const raw = b64d(text);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: raw.slice(0, 12), additionalData: enc.encode(`owen1:${direction}`) },
        this.key,
        raw.slice(12),
      );
      const msg = JSON.parse(dec.decode(plain));
      if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return null;
      if (typeof msg.ts !== "number" || typeof msg.mid !== "string") return null;
      if (Math.abs(Date.now() - msg.ts) > MAX_AGE_MS || this.seen.has(msg.mid)) return null;
      this.seen.set(msg.mid, Date.now());
      if (this.seen.size > 2000) this.seen.delete(this.seen.keys().next().value as string);
      return msg as Msg;
    } catch {
      return null;
    }
  }
}

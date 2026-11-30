// Sitne zajednicke funkcije.

const enc = new TextEncoder();

export const nowIso = () => new Date().toISOString();
export const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
export const agoMs = (ms: number) => new Date(Date.now() - ms).toISOString();

export function b64(buf: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
export const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const b64url = (buf: ArrayBuffer | Uint8Array) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Nasumican token od 32 bajta (256 bita), bezbedan za URL i kolacic. */
export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** Kratak nasumican id (za zahteve i mesta). */
export function shortId(): string {
  const a = crypto.getRandomValues(new Uint8Array(8));
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const normEmail = (s: unknown) => String(s ?? '').trim().toLowerCase().slice(0, 200);

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Ocisti tekst iz forme: string, bez razmaka na krajevima, najvise max znakova. */
export const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export const clientIp = (request: Request) => request.headers.get('CF-Connecting-IP') || 'lokalno';

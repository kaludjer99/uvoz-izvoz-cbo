// Hesiranje lozinki: PBKDF2-SHA256, isto kao u projektu mapa-trenera (lib/auth.js).
// U bazi se nikad ne cuva lozinka, samo 'pbkdf2$<iteracije>$<so base64>$<hes base64>'.
import { b64, unb64 } from '../lib/util';

const ITER = 100000; // najvise sto Workers dozvoljava za PBKDF2
const enc = new TextEncoder();

async function pbkdf2(password: string, salt: Uint8Array, iter: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITER))}`;
}

// Lazni hes za nepostojece naloge: provera traje isto, pa se iz brzine odgovora ne vidi ko ima nalog.
export const DUMMY_HASH = 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, salt, hash] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !hash || !(+iter > 0) || +iter > ITER) return false;
  const a = new Uint8Array(await pbkdf2(password, unb64(salt), +iter));
  const b = unb64(hash);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]; // poredjenje bez ranog izlaska
  return diff === 0;
}

/** Vraca poruku greske ili prazan string ako je lozinka prihvatljiva. */
export function checkPassword(p: unknown): string {
  const s = String(p ?? '');
  if (s.length < 10) return 'Lozinka mora imati bar 10 znakova.';
  if (s.length > 200) return 'Lozinka je predugačka.';
  return '';
}

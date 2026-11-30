// Pozivi API-ja. Greske sa servera dolaze kao { error: 'poruka na srpskom' } i bacaju se kao Error sa tom porukom.

let actAs = null;
/** Opstina u cije ime korisnik radi ("Radim kao"). Server uvek proverava da li sme. */
export function setActAs(id) { actAs = id || null; }

async function request(method, path, body) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  if (actAs) headers['X-Act-As'] = String(actAs);
  let res;
  try {
    res = await fetch(path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), credentials: 'same-origin' });
  } catch {
    throw Object.assign(new Error('Nema veze sa serverom. Proveri internet i pokušaj ponovo.'), { status: 0 });
  }
  let data = null;
  try { data = await res.json(); } catch { /* prazan ili ne-JSON odgovor */ }
  if (!res.ok) {
    const e = new Error((data && data.error) || 'Greška (' + res.status + '). Pokušaj ponovo.');
    e.status = res.status;
    e.data = data || {};
    throw e;
  }
  return data;
}

export const get = path => request('GET', path);
export const post = (path, body) => request('POST', path, body);

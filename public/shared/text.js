// Poredjenje imena opstina (masovno dodavanje, uvoz, odobravanje). Koriste i server i pregledac.

/** Ime bez dijakritike, razmaka i znakova: "Niš-Medijana" → "nismedijana". */
export function normName(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/[^a-z0-9]/g, '');
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Trazi opstinu po imenu. list: [{ id, name }].
 * Vraca { match } kad je ime isto (bez obzira na dijakritiku i razmake), inace { suggestion } sa najslicnijom.
 */
export function findMunicipality(text, list) {
  const n = normName(text);
  if (!n) return { match: null, suggestion: null };
  const exact = list.find(o => normName(o.name) === n);
  if (exact) return { match: exact, suggestion: null };
  let best = null, bestD = Infinity;
  for (const o of list) {
    const on = normName(o.name);
    const d = on.includes(n) || n.includes(on) ? Math.abs(on.length - n.length) * 0.5 : levenshtein(n, on);
    if (d < bestD) { bestD = d; best = o; }
  }
  return { match: null, suggestion: best && bestD <= Math.max(3, n.length / 2) ? best : null };
}

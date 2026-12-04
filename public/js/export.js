// Izvoz (kao mExport, exRows, exCopy, exCsv u Index.html): pregled teksta, Kopiraj (TSV) i Preuzmi CSV (; i UTF-8 sa BOM-om).
import { $, copyText, esc, icon, openModal, plural, toast } from './ui.js';

export const EX_HEAD = ['Region', 'Opština', 'Prioritet', 'Mogućnost glasanja', 'Funkcija', 'Ime', 'Prezime', 'JMBG',
  'Mesto prebivališta', 'Adresa prebivališta', 'Broj telefona', 'Imejl adresa', 'Nivo obuke', 'Lični smeštaj', 'Lični prevoz',
  'Kontaktiran', 'Komentar ciljane opštine', 'Opština koja daje', 'Provera', 'Napomena opštine koja daje', 'Analitički prioritet opštine'];
const TEXT_COLS = [7, 10]; // JMBG i telefon

/** Redovi za izvoz: samo popunjena mesta, po opstini pa redosledu mesta. */
export function exRows(rows, onlyOk) {
  return rows.filter(r => r.status === 'Popunjen' && (!onlyOk || r._ok))
    .slice().sort((a, b) => String(a.opstina).localeCompare(String(b.opstina), 'sr') || String(a.grupa).localeCompare(String(b.grupa)) || (a.seq - b.seq))
    .map(r => [r.region, r.opstina, r.prioritet, r.glasanje, r.funkcija, r.ime, r.prezime, r.jmbg, r.mesto, r.adresa,
      r.telefon, r.mejl, r.obuka, r.smestaj, r.prevoz, r.kontaktiran, r.komentar, r.daje, r._p.length ? r._p.map(p => p[0]).join(', ') : 'U redu', r.napomenaDaje, r.analitPrioritet]);
}

/** TSV za lepljenje u Sheets/Excel; JMBG i telefon kao tekst = prefiks '. */
export function toTsv(data, asText) {
  return [EX_HEAD].concat(data.map(a => a.map((x, i) => {
    let s = String(x == null ? '' : x).replace(/[\t\n\r]/g, ' ');
    if (asText && TEXT_COLS.includes(i) && s) s = "'" + s;
    return s;
  }))).map(a => a.join('\t')).join('\n');
}

/** CSV sa ; i UTF-8 BOM-om; JMBG i telefon kao tekst = ="...". */
export function toCsv(data, asText) {
  const q = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
  const lines = [EX_HEAD.map(q).join(';')].concat(data.map(a => a.map((x, i) => (asText && TEXT_COLS.includes(i) && x) ? '="' + String(x).replace(/"/g, '') + '"' : q(x)).join(';')));
  return '﻿' + lines.join('\r\n');
}

const EX = { rows: [], title: '' };

export function exportModal(rows, title) {
  EX.rows = rows; EX.title = title;
  const n = rows.filter(r => r.status === 'Popunjen').length, ok = rows.filter(r => r._ok).length;
  openModal('Izvoz podataka', `${esc(title)}: ${n} ${plural(n, 'osoba', 'osobe', 'osoba')}, od toga ${ok} kompletno`, `
    <div style="display:flex;gap:18px;flex-wrap:wrap">
      <label class="inline-check"><input type="checkbox" id="ex-ok" data-change="ex-refresh"> Samo kompletni i ispravni</label>
      <label class="inline-check" title="Da Sheets/Excel ne obrišu nulu na početku JMBG-a i plus kod telefona"><input type="checkbox" id="ex-txt" checked data-change="ex-refresh"> JMBG i telefon kao tekst</label>
    </div>
    <label class="sr-only" for="ex-t">Tekst za izvoz</label><textarea id="ex-t" class="export-text" readonly></textarea>
    <p class="muted small" style="margin:0">Kolone su istim redom kao u staroj tabeli. "Kopiraj" pa nalepi u Google Sheets ili Excel, ili preuzmi CSV fajl.</p>
    <div class="actions-row"><button class="btn line" data-action="modal-close">Zatvori</button><button class="btn line" data-act="ex-csv">${icon('download')}Preuzmi CSV</button><button class="btn primary" data-act="ex-copy">${icon('copy')}Kopiraj</button></div>`, { wide: true });
  refresh();
}

const data = () => exRows(EX.rows, $('#ex-ok').checked);
function refresh() { $('#ex-t').value = toTsv(data(), $('#ex-txt').checked); }

function csv() {
  const blob = new Blob([toCsv(data(), $('#ex-txt').checked)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ('kontrolori-' + EX.title + '-' + new Date().toISOString().slice(0, 10)).replace(/[^\wčćžšđČĆŽŠĐ.-]+/g, '-') + '.csv';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('CSV je preuzet');
}

export const actions = {
  'ex-refresh': refresh,
  'ex-copy': () => copyText($('#ex-t').value, $('#ex-t')),
  'ex-csv': csv,
};

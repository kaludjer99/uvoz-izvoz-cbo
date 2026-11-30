/**
 * UVOZ KONTROLORA
 * Apps Script web aplikacija vezana za jednu Google tabelu.
 *
 * Pristup: aplikacija radi "kao korisnik koji je otvara", pa vidi tabelu
 * samo onaj s kim je tabela podeljena (Editor). Ko nema pristup tabeli,
 * dobija poruku "Nemaš pristup".
 *
 * Postavljanje: vidi UPUTSTVO.md
 */

// ===================== PODEŠAVANJA =====================

const CONFIG = {
  funkcije: ['ČBO', 'Uzorak'],
  prioriteti: ['Visok', 'Srednji', 'Nizak'],
  glasanje: ['Žrtvuju glasove', 'Glasaju pa putuju', 'Prebacuju glasanje'],
  obuka: ['Online', 'Online i Malverzacije', 'Malverzacije'],
  minGodina: 18,
  // Link Google forme za zahtev pristupa (vidi UPUTSTVO.md). Prazno = dugme se ne prikazuje.
  formaZaPristup: '',
  // Link tabele za Google "Request access". Prazno = aplikacija ga sama zapamti
  // čim je prvi put otvoriš ti (ili bilo ko sa pristupom).
  tabelaZaPristup: '',
  // Ime lista u koji forma upisuje odgovore
  listZahtevaPristupa: 'Zahtevi za pristup',
  maxMestaPoZahtevu: 200
};

const TZ = 'Europe/Belgrade';
const SH = { Z: 'Zahtevi', K: 'Korisnici', O: 'Opstine', L: 'Log' };

// Kolone lista "Zahtevi" (jedan red = jedno mesto za kontrolora)
const FIELDS = [
  ['id', 'ID'], ['grupa', 'Grupa'], ['kreirano', 'Kreirano'], ['kreirao', 'Kreirao'],
  ['region', 'Region'], ['opstina', 'Opština (traži)'], ['funkcija', 'Funkcija'],
  ['prioritet', 'Prioritet'], ['glasanje', 'Mogućnost glasanja'], ['napomena', 'Napomena zahteva'],
  ['status', 'Status'], ['daje', 'Opština (daje)'], ['popunio', 'Popunio'], ['popunjeno', 'Popunjeno'],
  ['ime', 'Ime'], ['prezime', 'Prezime'], ['jmbg', 'JMBG'],
  ['mesto', 'Mesto prebivališta'], ['adresa', 'Adresa prebivališta'],
  ['telefon', 'Telefon'], ['mejl', 'Mejl'], ['obuka', 'Nivo obuke'],
  ['smestaj', 'Lični smeštaj'], ['prevoz', 'Lični prevoz'],
  ['kontaktiran', 'Kontaktiran'], ['komentar', 'Komentar ciljane opštine'],
  ['izmenjeno', 'Izmenjeno'], ['izmenio', 'Izmenio']
];
const KEYS = FIELDS.map(function (f) { return f[0]; });
const PERSON_KEYS = ['ime', 'prezime', 'jmbg', 'mesto', 'adresa', 'telefon', 'mejl', 'obuka', 'smestaj', 'prevoz'];
const ST = { OPEN: 'Otvoren', FILLED: 'Popunjen', CANCELLED: 'Otkazan' };

const OPSTINE_DEFAULT = {
  'Beograd': ['Barajevo', 'Voždovac', 'Vračar', 'Grocka', 'Zvezdara', 'Zemun', 'Lazarevac', 'Mladenovac',
    'Novi Beograd', 'Obrenovac', 'Palilula', 'Rakovica', 'Savski venac', 'Sopot', 'Stari grad', 'Surčin',
    'Čukarica', 'Velika Plana', 'Pančevo', 'Smederevo', 'Smederevska Palanka'],
  'Novi Sad': ['Ada', 'Alibunar', 'Apatin', 'Bač', 'Bačka Palanka', 'Bačka Topola', 'Bački Petrovac', 'Bela Crkva',
    'Beočin', 'Bečej', 'Vrbas', 'Vršac', 'Žabalj', 'Žitište', 'Zrenjanin', 'Inđija', 'Irig', 'Kanjiža', 'Kikinda',
    'Kovačica', 'Kovin', 'Kula', 'Mali Iđoš', 'Nova Crnja', 'Novi Bečej', 'Novi Kneževac', 'Novi Sad', 'Opovo',
    'Odžaci', 'Pećinci', 'Plandište', 'Ruma', 'Senta', 'Sečanj', 'Sombor', 'Srbobran', 'Sremska Mitrovica',
    'Sremski Karlovci', 'Stara Pazova', 'Subotica', 'Temerin', 'Titel', 'Čoka', 'Šid'],
  'Zapad': ['Arilje', 'Bajina Bašta', 'Bogatić', 'Brus', 'Valjevo', 'Vladimirci', 'Gornji Milanovac', 'Ivanjica',
    'Kosjerić', 'Koceljeva', 'Krupanj', 'Lajkovac', 'Loznica', 'Lučani', 'Ljubovija', 'Mali Zvornik', 'Mionica',
    'Nova Varoš', 'Novi Pazar', 'Osečina', 'Požega', 'Priboj', 'Prijepolje', 'Raška', 'Sjenica', 'Tutin', 'Ub',
    'Užice', 'Užice-Sevojno', 'Čajetina', 'Šabac'],
  'Kragujevac': ['Aleksandrovac', 'Aranđelovac', 'Batočina', 'Varvarin', 'Vrnjačka Banja', 'Jagodina', 'Knić',
    'Kragujevac', 'Kraljevo', 'Kruševac', 'Lapovo', 'Ljig', 'Rača', 'Rekovac', 'Topola', 'Trstenik', 'Ćićevac', 'Čačak'],
  'Istok': ['Boljevac', 'Bor', 'Veliko Gradište', 'Vlasotince', 'Golubac', 'Despotovac', 'Žabari', 'Žagubica',
    'Zaječar', 'Kladovo', 'Knjaževac', 'Kučevo', 'Majdanpek', 'Malo Crniće', 'Negotin', 'Paraćin',
    'Petrovac na Mlavi', 'Požarevac', 'Požarevac-Kostolac', 'Svilajnac', 'Sokobanja', 'Ćuprija'],
  'Niš': ['Aleksinac', 'Babušnica', 'Bela Palanka', 'Blace', 'Bojnik', 'Bosilegrad', 'Bujanovac', 'Vladičin Han',
    'Vranje', 'Vranje-Vranjska Banja', 'Gadžin Han', 'Dimitrovgrad', 'Doljevac', 'Žitorađa', 'Kuršumlija', 'Lebane',
    'Leskovac', 'Medveđa', 'Merošina', 'Niš-Medijana', 'Niš-Niška Banja', 'Niš-Palilula', 'Niš-Pantelej',
    'Niš-Crveni Krst', 'Pirot', 'Preševo', 'Prokuplje', 'Ražanj', 'Svrljig', 'Surdulica', 'Trgovište', 'Crna Trava']
};

// ===================== PROVERE (koristi ih i server i stranica) =====================

function checkJmbg(raw) {
  var s = String(raw == null ? '' : raw).replace(/[\s.\-]/g, '');
  if (!s) return { ok: false, empty: true, msg: 'JMBG nije unet' };
  if (!/^\d{13}$/.test(s)) return { ok: false, msg: 'JMBG mora imati tačno 13 cifara (sada ' + s.length + ')' };
  var d = s.split('').map(Number);
  var dd = +s.slice(0, 2), mm = +s.slice(2, 4), yyy = +s.slice(4, 7);
  var yyyy = yyy >= 800 ? 1000 + yyy : 2000 + yyy;
  var dt = new Date(yyyy, mm - 1, dd);
  if (dt.getFullYear() !== yyyy || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) {
    return { ok: false, msg: 'Prvih 7 cifara nije ispravan datum rođenja' };
  }
  var w = [7, 6, 5, 4, 3, 2], sum = 0;
  for (var i = 0; i < 6; i++) sum += w[i] * (d[i] + d[i + 6]);
  var m = 11 - (sum % 11);
  if (m > 9) m = 0;
  if (m !== d[12]) return { ok: false, msg: 'Kontrolna cifra ne odgovara, verovatno je neka cifra pogrešno ukucana' };
  var now = new Date();
  var age = now.getFullYear() - yyyy - ((now.getMonth() < mm - 1 || (now.getMonth() === mm - 1 && now.getDate() < dd)) ? 1 : 0);
  var born = ('0' + dd).slice(-2) + '.' + ('0' + mm).slice(-2) + '.' + yyyy + '.';
  if (dt > now) return { ok: false, msg: 'Datum rođenja iz JMBG-a (' + born + ') je u budućnosti' };
  if (age < 18) return { ok: false, msg: 'Prema JMBG-u osoba ima ' + age + ' god. (rođena ' + born + '), mora biti punoletna' };
  if (age > 100) return { ok: false, msg: 'Prema JMBG-u osoba ima ' + age + ' god., proveri broj' };
  return { ok: true, value: s, born: born, age: age };
}

function normPhone(raw) {
  var t = String(raw == null ? '' : raw).replace(/[\s\-\/().]/g, '');
  if (t.indexOf('00') === 0) t = '+' + t.slice(2);
  if (/^0\d/.test(t)) t = '+381' + t.slice(1);
  if (/^381\d/.test(t)) t = '+' + t;
  return t;
}

function phoneOk(raw) {
  var t = normPhone(raw);
  return /^\+3816\d{7,8}$/.test(t) || /^\+381[1-5]\d{6,8}$/.test(t) || /^\+(?!381)\d{8,14}$/.test(t);
}

function emailOk(raw) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(raw || ''));
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function validatorsSource_() {
  return [checkJmbg, normPhone, phoneOk, emailOk].map(function (f) { return f.toString(); }).join('\n\n');
}

// ===================== WEB =====================

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Uvoz kontrolora')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ===================== POMOĆNE =====================

function ss_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('NO_ACCESS');
  return ss;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('U tabeli nedostaje list "' + name + '". Vlasnik treba da pokrene funkciju setup.');
  return sh;
}

function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function me_() {
  var e = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!e) throw new Error('Ne mogu da utvrdim tvoj Google nalog. Prijavi se i otvori link ponovo.');
  return e;
}
function shortId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }

function readRows_() {
  var sh = sheet_(SH.Z);
  var n = sh.getLastRow();
  if (n < 2) return [];
  var vals = sh.getRange(2, 1, n - 1, KEYS.length).getDisplayValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (!vals[i][0]) continue;
    var o = { _row: i + 2 };
    for (var j = 0; j < KEYS.length; j++) o[KEYS[j]] = vals[i][j];
    out.push(o);
  }
  return out;
}

function writeRow_(sh, obj) {
  var r = sh.getRange(obj._row, 1, 1, KEYS.length);
  r.setNumberFormat('@');
  r.setValues([KEYS.map(function (k) { return obj[k] == null ? '' : String(obj[k]); })]);
}

function appendRows_(sh, objs) {
  if (!objs.length) return;
  var start = sh.getLastRow() + 1;
  var r = sh.getRange(start, 1, objs.length, KEYS.length);
  r.setNumberFormat('@');
  r.setValues(objs.map(function (o) { return KEYS.map(function (k) { return o[k] == null ? '' : String(o[k]); }); }));
}

function readUsers_() {
  var sh = sheet_(SH.K);
  var n = sh.getLastRow();
  var map = {};
  if (n < 2) return map;
  sh.getRange(2, 1, n - 1, 7).getDisplayValues().forEach(function (r, i) {
    var e = String(r[0] || '').trim().toLowerCase();
    if (!e) return;
    map[e] = { email: e, ime: r[1], opstina: r[2], admin: String(r[3]).trim().toLowerCase() === 'da', region: String(r[6] || '').trim(), _row: i + 2 };
  });
  return map;
}

function readOpstine_() {
  var sh = sheet_(SH.O);
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, 2).getDisplayValues()
    .filter(function (r) { return r[1]; })
    .map(function (r) { return { region: r[0], opstina: r[1] }; });
}

function log_(akcija, id, detalji) {
  try {
    var sh = ss_().getSheetByName(SH.L);
    if (sh) sh.appendRow([now_(), me_(), akcija, id || '', detalji || '']);
  } catch (e) { /* log nije kritičan */ }
}

function regionOf_(opstina) {
  var o = readOpstine_().filter(function (x) { return x.opstina === opstina; })[0];
  return o ? o.region : '';
}

// Ko radi i u ime koje opštine.
// Admin: bilo koja opština. Regionalni koordinator: bilo koja opština svog regiona.
function ctx_(actAs) {
  var email = me_();
  var u = readUsers_()[email];
  if (!u) throw new Error('Nisi registrovan. Osveži stranicu.');
  var opstina = u.opstina;
  if (actAs && actAs !== u.opstina) {
    if (u.admin) opstina = actAs;
    else if (u.region && regionOf_(actAs) === u.region) opstina = actAs;
    else throw new Error('Nemaš pravo da radiš u ime opštine ' + actAs + '.');
  }
  if (!opstina) throw new Error('Nije izabrana opština.');
  return { email: email, user: u, admin: u.admin, opstina: opstina };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Neko drugi upravo upisuje podatke. Pokušaj ponovo za par sekundi.');
  try {
    var msg = fn();
    SpreadsheetApp.flush();
    return { ok: true, msg: msg || 'Sačuvano', rows: readRows_() };
  } finally {
    lock.releaseLock();
  }
}

function cleanPerson_(p, rows, exceptId) {
  var o = {};
  PERSON_KEYS.forEach(function (k) {
    o[k] = String(p && p[k] != null ? p[k] : '').trim().slice(0, 200);
  });
  if (!o.ime || !o.prezime) throw new Error('Ime i prezime su obavezni.');
  if (o.jmbg) {
    var c = checkJmbg(o.jmbg);
    if (!c.ok) throw new Error('JMBG: ' + c.msg);
    o.jmbg = c.value;
    var dup = rows.filter(function (r) { return r.status !== ST.CANCELLED && r.jmbg === o.jmbg && r.id !== exceptId; })[0];
    if (dup) throw new Error('Osoba sa ovim JMBG-om je već uneta (' + dup.ime + ' ' + dup.prezime + ', ide u ' + dup.opstina + ', dala opština ' + dup.daje + ').');
  }
  if (o.telefon) o.telefon = normPhone(o.telefon);
  if (o.mejl && !emailOk(o.mejl)) throw new Error('Mejl adresa nije ispravna.');
  if (o.obuka && CONFIG.obuka.indexOf(o.obuka) < 0) o.obuka = '';
  ['smestaj', 'prevoz'].forEach(function (k) { if (['Da', 'Ne'].indexOf(o[k]) < 0) o[k] = ''; });
  return o;
}

function canEditRequest_(c, row) { return c.admin || row.opstina === c.opstina; }
function canEditPerson_(c, row) { return c.admin || row.daje === c.opstina; }

// ===================== API ZA STRANICU =====================

function rememberUrl_() {
  try {
    var p = PropertiesService.getScriptProperties();
    var u = ss_().getUrl();
    if (p.getProperty('TABELA_URL') !== u) p.setProperty('TABELA_URL', u);
  } catch (e) { }
}

function tabelaUrl_() {
  if (CONFIG.tabelaZaPristup) return CONFIG.tabelaZaPristup;
  try { return PropertiesService.getScriptProperties().getProperty('TABELA_URL') || ''; } catch (e) { return ''; }
}

function api_init() {
  var email = '';
  try { email = String(Session.getActiveUser().getEmail() || ''); } catch (e) { }
  try {
    var users = readUsers_();
    rememberUrl_();
    var u = users[email.toLowerCase()] || null;
    var pending = 0;
    if (u && u.admin) {
      try { pending = readAccess_().items.filter(function (i) { return !i.status; }).length; } catch (e) { }
    }
    return {
      ok: true,
      email: email,
      user: u,
      opstine: readOpstine_(),
      config: CONFIG,
      rows: readRows_(),
      pending: pending
    };
  } catch (e) {
    return { ok: false, email: email, formUrl: CONFIG.formaZaPristup, tabelaUrl: CONFIG.formaZaPristup ? '' : tabelaUrl_(), detail: String(e && e.message || e) };
  }
}

// ===================== PRISTUP (samo admin) =====================

function accessSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(CONFIG.listZahtevaPristupa);
  if (sh) return sh;
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    if (/^(form responses|odgovori)/i.test(all[i].getName())) return all[i];
  }
  return null;
}

function accessCols_(head) {
  function find(re) { for (var i = 0; i < head.length; i++) if (re.test(String(head[i]))) return i; return -1; }
  return {
    vreme: find(/timestamp|vremensk|oznaka vremena/i),
    email: find(/e-?mail|e-?po[sš]t|imejl|mejl/i),
    ime: find(/^ime|ime i prezime|name/i),
    opstina: find(/op[sš]tin/i),
    napomena: find(/napomen|poruk|komentar/i),
    status: find(/^status$/i),
    odlucio: find(/^odlu[cč]io$/i),
    vremeOdluke: find(/^vreme odluke$/i)
  };
}

function readAccess_() {
  var sh = accessSheet_();
  if (!sh) return { sheet: null, items: [] };
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return { sheet: sh, items: [] };
  var vals = sh.getRange(1, 1, lr, lc).getDisplayValues();
  var col = accessCols_(vals[0]);
  var items = [];
  for (var r = 1; r < vals.length; r++) {
    var v = vals[r];
    var email = col.email >= 0 ? String(v[col.email]).trim().toLowerCase() : '';
    if (!email) continue;
    items.push({
      row: r + 1, email: email,
      vreme: col.vreme >= 0 ? v[col.vreme] : '',
      ime: col.ime >= 0 ? v[col.ime] : '',
      opstina: col.opstina >= 0 ? v[col.opstina] : '',
      napomena: col.napomena >= 0 ? v[col.napomena] : '',
      status: col.status >= 0 ? v[col.status] : '',
      odlucio: col.odlucio >= 0 ? v[col.odlucio] : '',
      vremeOdluke: col.vremeOdluke >= 0 ? v[col.vremeOdluke] : ''
    });
  }
  return { sheet: sh, items: items, col: col };
}

function setAccessStatus_(acc, row, status, who) {
  var sh = acc.sheet, col = acc.col;
  if (col.status < 0) {
    var lc = sh.getLastColumn();
    sh.getRange(1, lc + 1, 1, 3).setValues([['Status', 'Odlučio', 'Vreme odluke']]).setFontWeight('bold');
    col.status = lc; col.odlucio = lc + 1; col.vremeOdluke = lc + 2;
  }
  sh.getRange(row, col.status + 1).setValue(status);
  sh.getRange(row, col.odlucio + 1).setValue(who);
  sh.getRange(row, col.vremeOdluke + 1).setValue(now_());
}

function requireAdmin_() {
  var c = ctx_(null);
  if (!c.admin) throw new Error('Ovo može samo admin.');
  return c;
}

function editors_() {
  var ss = ss_(), set = {};
  try { var o = ss.getOwner(); if (o) set[o.getEmail().toLowerCase()] = 'vlasnik'; } catch (e) { }
  ss.getEditors().forEach(function (u) { var e = u.getEmail().toLowerCase(); if (!set[e]) set[e] = 'editor'; });
  return set;
}

function ensureUserHeader_(sh) {
  if (!sh.getRange(1, 6).getValue()) sh.getRange(1, 6).setValue('Napomena').setFontWeight('bold').setBackground('#e8eef6');
  if (!sh.getRange(1, 7).getValue()) sh.getRange(1, 7).setValue('Koordinator regiona').setFontWeight('bold').setBackground('#e8eef6');
}

function upsertUser_(email, ime, opstina, admin, napomena, region) {
  var sh = sheet_(SH.K);
  ensureUserHeader_(sh);
  var u = readUsers_()[email];
  if (u) {
    sh.getRange(u._row, 2, 1, 3).setValues([[ime, opstina, admin ? 'Da' : 'Ne']]);
    if (napomena) sh.getRange(u._row, 6).setValue(napomena);
    sh.getRange(u._row, 7).setValue(region || '');
  } else {
    var r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, 7).setNumberFormat('@').setValues([[email, ime, opstina, admin ? 'Da' : 'Ne', now_(), napomena || '', region || '']]);
  }
}

function checkOpstina_(opstina) {
  if (!readOpstine_().some(function (o) { return o.opstina === opstina; })) throw new Error('Izaberi opštinu sa spiska.');
}

function checkRegion_(region) {
  if (!region) return '';
  if (!readOpstine_().some(function (o) { return o.region === region; })) throw new Error('Nepoznat region: ' + region);
  return region;
}

/** Sve što admin vidi na kartici Pristup. */
function api_adminAccess() {
  var c = requireAdmin_();
  var acc = readAccess_();
  var ed = editors_();
  var users = readUsers_();
  var req = acc.items.map(function (i) { i.imaPristup = !!ed[i.email]; i.registrovan = !!users[i.email]; return i; });
  var list = Object.keys(users).map(function (e) {
    var u = users[e];
    return { email: e, ime: u.ime, opstina: u.opstina, admin: u.admin, region: u.region, pristup: ed[e] || '' };
  });
  Object.keys(ed).forEach(function (e) {
    if (!users[e]) list.push({ email: e, ime: '', opstina: '', admin: false, pristup: ed[e], nijeRegistrovan: true });
  });
  return { ok: true, formaPodesena: !!acc.sheet, formUrl: CONFIG.formaZaPristup, tabelaUrl: tabelaUrl_(), zahtevi: req, korisnici: list, ja: c.email };
}

function api_approve(row, ime, opstina, admin, region) {
  var c = requireAdmin_();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var acc = readAccess_();
    var it = acc.items.filter(function (i) { return i.row === row; })[0];
    if (!it) throw new Error('Zahtev nije pronađen.');
    ime = String(ime || it.ime || '').trim();
    checkOpstina_(opstina);
    region = checkRegion_(region);
    ss_().addEditor(it.email);
    upsertUser_(it.email, ime, opstina, !!admin, 'Odobreno iz zahteva', region);
    setAccessStatus_(acc, row, 'Odobreno', c.email);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  log_('Odobren pristup', '', it.email + ' / ' + opstina);
  return api_adminAccess();
}

function api_reject(row) {
  var c = requireAdmin_();
  var acc = readAccess_();
  var it = acc.items.filter(function (i) { return i.row === row; })[0];
  if (!it) throw new Error('Zahtev nije pronađen.');
  setAccessStatus_(acc, row, 'Odbijeno', c.email);
  log_('Odbijen pristup', '', it.email);
  return api_adminAccess();
}

/** Admin ručno dodaje korisnika (bez forme). */
function api_addUser(email, ime, opstina, admin, region) {
  requireAdmin_();
  email = String(email || '').trim().toLowerCase();
  if (!emailOk(email)) throw new Error('Mejl adresa nije ispravna.');
  checkOpstina_(opstina);
  region = checkRegion_(region);
  ss_().addEditor(email);
  upsertUser_(email, String(ime || '').trim(), opstina, !!admin, 'Dodao admin', region);
  log_('Dodat korisnik', '', email + ' / ' + opstina);
  return api_adminAccess();
}

function api_updateUser(email, ime, opstina, admin, region) {
  var c = requireAdmin_();
  email = String(email || '').toLowerCase();
  checkOpstina_(opstina);
  if (email === c.email && !admin) throw new Error('Ne možeš sebi da skineš admin prava.');
  region = checkRegion_(region);
  upsertUser_(email, String(ime || '').trim(), opstina, !!admin, '', region);
  log_('Izmenjen korisnik', '', email + ' / ' + opstina);
  return api_adminAccess();
}

function api_revoke(email) {
  var c = requireAdmin_();
  email = String(email || '').toLowerCase();
  if (email === c.email) throw new Error('Ne možeš sebi da ukloniš pristup.');
  var ed = editors_();
  if (ed[email] === 'vlasnik') throw new Error('Vlasniku tabele ne može da se ukloni pristup.');
  try { ss_().removeEditor(email); } catch (e) { }
  try { ss_().removeViewer(email); } catch (e) { }
  var u = readUsers_()[email];
  if (u) {
    var ks = sheet_(SH.K);
    ks.getRange(u._row, 4).setValue('Ne');
    ks.getRange(u._row, 6, 1, 2).setValues([['Pristup uklonjen ' + now_(), '']]);
  }
  log_('Uklonjen pristup', '', email);
  return api_adminAccess();
}

function api_register(ime, opstina) {
  var email = me_();
  ime = String(ime || '').trim().slice(0, 100);
  if (!ime) throw new Error('Upiši ime.');
  var ok = readOpstine_().some(function (o) { return o.opstina === opstina; });
  if (!ok) throw new Error('Izaberi opštinu sa spiska.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(SH.K);
    var u = readUsers_()[email];
    if (u) {
      sh.getRange(u._row, 2, 1, 2).setValues([[ime, opstina]]);
    } else {
      var r = sh.getLastRow() + 1;
      sh.getRange(r, 1, 1, 5).setNumberFormat('@').setValues([[email, ime, opstina, 'Ne', now_()]]);
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  log_('Registracija', '', ime + ' / ' + opstina);
  return api_init();
}

/** Novi zahtev, ili dodavanje mesta postojećem (ako je zadata grupa). */
function api_createRequest(p, grupa, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var rows = readRows_();
    var broj = parseInt(p && p.broj, 10);
    if (!(broj >= 1 && broj <= CONFIG.maxMestaPoZahtevu)) throw new Error('Broj mesta mora biti između 1 i ' + CONFIG.maxMestaPoZahtevu + '.');
    var base;
    if (grupa) {
      base = rows.filter(function (r) { return r.grupa === grupa; })[0];
      if (!base) throw new Error('Zahtev nije pronađen.');
      if (!canEditRequest_(c, base)) throw new Error('Možeš da menjaš samo zahteve svoje opštine.');
    } else {
      var q = cleanReq_(p);
      base = {
        grupa: shortId_(), region: regionOf_(c.opstina), opstina: c.opstina, funkcija: q.funkcija,
        prioritet: q.prioritet, glasanje: q.glasanje, napomena: q.napomena
      };
    }
    var t = now_(), objs = [];
    for (var i = 0; i < broj; i++) {
      objs.push({
        id: shortId_(), grupa: base.grupa, kreirano: t, kreirao: c.email, region: base.region,
        opstina: base.opstina, funkcija: base.funkcija, prioritet: base.prioritet, glasanje: base.glasanje,
        napomena: base.napomena, status: ST.OPEN, izmenjeno: t, izmenio: c.email
      });
    }
    appendRows_(sh, objs);
    log_(grupa ? 'Dodata mesta' : 'Novi zahtev', base.grupa, base.opstina + ', ' + base.funkcija + ', ' + broj + ' mesta');
    return grupa ? ('Dodato mesta: ' + broj) : ('Zahtev napravljen: ' + broj + ' mesta');
  });
}

function cleanReq_(p) {
  p = p || {};
  if (CONFIG.funkcije.indexOf(p.funkcija) < 0) throw new Error('Izaberi funkciju.');
  if (CONFIG.prioriteti.indexOf(p.prioritet) < 0) throw new Error('Izaberi prioritet.');
  if (CONFIG.glasanje.indexOf(p.glasanje) < 0) throw new Error('Izaberi mogućnost glasanja.');
  return { funkcija: p.funkcija, prioritet: p.prioritet, glasanje: p.glasanje, napomena: String(p.napomena || '').trim().slice(0, 300) };
}

/**
 * Izmena zahteva. n = 0: menja ceo zahtev (sva mesta, i popunjena).
 * n > 0: odvaja n otvorenih mesta u novi zahtev sa novim podešavanjima.
 */
function api_updateRequest(grupa, p, n, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var rows = readRows_().filter(function (r) { return r.grupa === grupa && r.status !== ST.CANCELLED; });
    if (!rows.length) throw new Error('Zahtev nije pronađen.');
    if (!canEditRequest_(c, rows[0])) throw new Error('Možeš da menjaš samo zahteve svoje opštine.');
    var q = cleanReq_(p);
    n = parseInt(n, 10) || 0;
    var target = rows, newG = grupa, t = now_();
    if (n > 0) {
      var open = rows.filter(function (r) { return r.status === ST.OPEN; });
      if (n > open.length) throw new Error('U zahtevu ima samo ' + open.length + ' otvorenih mesta.');
      target = open.slice(-n);
      newG = (n === rows.length) ? grupa : shortId_();
    }
    target.forEach(function (r) {
      r.grupa = newG; r.funkcija = q.funkcija; r.prioritet = q.prioritet; r.glasanje = q.glasanje; r.napomena = q.napomena;
      r.izmenjeno = t; r.izmenio = c.email;
      writeRow_(sh, r);
    });
    log_(n > 0 ? 'Odvojen deo zahteva' : 'Izmenjen zahtev', newG, rows[0].opstina + ': ' + target.length + ' mesta, ' + q.funkcija + ', ' + q.prioritet + ', ' + q.glasanje);
    return n > 0 ? ('Odvojeno ' + target.length + ' mesta u novi zahtev') : 'Zahtev izmenjen';
  });
}

/** Otkazuje do n otvorenih mesta u zahtevu (smanjenje broja). */
function api_cancelOpen(grupa, n, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var open = readRows_().filter(function (r) { return r.grupa === grupa && r.status === ST.OPEN; });
    if (!open.length) throw new Error('U ovom zahtevu nema otvorenih mesta.');
    if (!canEditRequest_(c, open[0])) throw new Error('Možeš da menjaš samo zahteve svoje opštine.');
    n = Math.min(parseInt(n, 10) || 0, open.length);
    if (n < 1) throw new Error('Upiši broj mesta.');
    var t = now_();
    open.slice(-n).forEach(function (r) {
      r.status = ST.CANCELLED; r.izmenjeno = t; r.izmenio = c.email;
      writeRow_(sh, r);
    });
    log_('Smanjen zahtev', grupa, 'Otkazano mesta: ' + n);
    return 'Otkazano mesta: ' + n;
  });
}

/** Opština koja daje dodaje osobu na prvo slobodno mesto u zahtevu. */
function api_fill(grupa, person, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var rows = readRows_();
    var slot = rows.filter(function (r) { return r.grupa === grupa && r.status === ST.OPEN; })[0];
    if (!slot) throw new Error('Sva mesta u ovom zahtevu su u međuvremenu popunjena ili otkazana.');
    if (slot.opstina === c.opstina && !c.admin) throw new Error('Ne možeš da popuniš zahtev sopstvene opštine.');
    var o = cleanPerson_(person, rows, null);
    var t = now_();
    PERSON_KEYS.forEach(function (k) { slot[k] = o[k]; });
    slot.status = ST.FILLED; slot.daje = c.opstina; slot.popunio = c.email; slot.popunjeno = t;
    slot.kontaktiran = 'Ne'; slot.komentar = '';
    slot.izmenjeno = t; slot.izmenio = c.email;
    writeRow_(sh, slot);
    log_('Dodata osoba', slot.id, o.ime + ' ' + o.prezime + ' -> ' + slot.opstina + ' (daje ' + c.opstina + ')');
    return 'Dodato: ' + o.ime + ' ' + o.prezime;
  });
}

function api_updatePerson(id, person, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var rows = readRows_();
    var row = rows.filter(function (r) { return r.id === id; })[0];
    if (!row || row.status !== ST.FILLED) throw new Error('Unos nije pronađen.');
    if (!canEditPerson_(c, row)) throw new Error('Podatke menja opština koja je dala osobu.');
    var o = cleanPerson_(person, rows, id);
    PERSON_KEYS.forEach(function (k) { row[k] = o[k]; });
    row.izmenjeno = now_(); row.izmenio = c.email;
    writeRow_(sh, row);
    log_('Izmena osobe', id, o.ime + ' ' + o.prezime);
    return 'Izmene sačuvane';
  });
}

/** Opština koja je dala osobu je povlači, mesto se ponovo otvara. */
function api_release(id, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var row = readRows_().filter(function (r) { return r.id === id; })[0];
    if (!row || row.status !== ST.FILLED) throw new Error('Unos nije pronađen.');
    if (!canEditPerson_(c, row)) throw new Error('Osobu može da povuče samo opština koja ju je dala.');
    var who = row.ime + ' ' + row.prezime;
    PERSON_KEYS.concat(['daje', 'popunio', 'popunjeno', 'kontaktiran', 'komentar']).forEach(function (k) { row[k] = ''; });
    row.status = ST.OPEN; row.izmenjeno = now_(); row.izmenio = c.email;
    writeRow_(sh, row);
    log_('Povučena osoba', id, who);
    return 'Povučeno: ' + who + '. Mesto je ponovo otvoreno.';
  });
}

/** Ciljana opština beleži kontakt i komentar. */
function api_setContact(id, kontaktiran, komentar, actAs) {
  return withLock_(function () {
    var c = ctx_(actAs);
    var sh = sheet_(SH.Z);
    var row = readRows_().filter(function (r) { return r.id === id; })[0];
    if (!row || row.status !== ST.FILLED) throw new Error('Unos nije pronađen.');
    if (!canEditRequest_(c, row)) throw new Error('Kontakt beleži opština koja je tražila osobu.');
    row.kontaktiran = kontaktiran ? 'Da' : 'Ne';
    row.komentar = String(komentar || '').trim().slice(0, 500);
    row.izmenjeno = now_(); row.izmenio = c.email;
    writeRow_(sh, row);
    log_('Kontakt', id, row.kontaktiran + (row.komentar ? ' / ' + row.komentar : ''));
    return 'Sačuvano';
  });
}

// ===================== JEDNOKRATNO POSTAVLJANJE =====================

/** Pokreni jednom iz editora (Run > setup). Pravi listove i upisuje tebe kao admina. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var me = String(Session.getActiveUser().getEmail() || '').toLowerCase();

  function mk(name, headers) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e8eef6');
      sh.setFrozenRows(1);
    }
    return sh;
  }

  var z = mk(SH.Z, FIELDS.map(function (f) { return f[1]; }));
  z.getRange(1, 1, z.getMaxRows(), KEYS.length).setNumberFormat('@');

  var k = mk(SH.K, ['Mejl', 'Ime', 'Opština', 'Admin', 'Registrovan', 'Napomena', 'Koordinator regiona']);
  k.getRange(1, 1, k.getMaxRows(), 7).setNumberFormat('@');
  ensureUserHeader_(k);
  if (me && !readUsers_()[me]) k.appendRow([me, '', '', 'Da', now_()]);

  var o = mk(SH.O, ['Region', 'Opština']);
  if (o.getLastRow() < 2) {
    var rows = [];
    Object.keys(OPSTINE_DEFAULT).forEach(function (r) { OPSTINE_DEFAULT[r].forEach(function (n) { rows.push([r, n]); }); });
    o.getRange(2, 1, rows.length, 2).setValues(rows);
  }

  mk(SH.L, ['Vreme', 'Korisnik', 'Akcija', 'ID / grupa', 'Detalji']);
  try { PropertiesService.getScriptProperties().setProperty('TABELA_URL', ss.getUrl()); } catch (e) { }

  // Upozorenje ako neko ručno menja listove (aplikaciju ne blokira)
  [z, k].forEach(function (sh) {
    if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length === 0) {
      sh.protect().setDescription('Menjaj kroz aplikaciju, ne ručno').setWarningOnly(true);
    }
  });

  // Ukloni prazan podrazumevani list
  var ours = [SH.Z, SH.K, SH.O, SH.L];
  ss.getSheets().forEach(function (sh) {
    if (ours.indexOf(sh.getName()) < 0 && sh.getLastRow() === 0 && sh.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });
}

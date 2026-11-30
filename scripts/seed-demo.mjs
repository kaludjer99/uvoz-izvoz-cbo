// Puni LOKALNU bazu primerima (zahtevi, mesta, ljudi) za razvoj: npm run seed:demo
// Brise postojece zahteve i mesta u lokalnoj bazi. Nikad ne radi nad udaljenom bazom.
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)];
const q = s => (s == null ? 'NULL' : "'" + String(s).replace(/'/g, "''") + "'");

function jmbg(dd, mm, yyyy, rr, bbb) {
  const p = (n, l) => String(n).padStart(l, '0');
  const s = p(dd, 2) + p(mm, 2) + p(yyyy % 1000, 3) + p(rr, 2) + p(bbb, 3);
  const d = s.split('').map(Number), w = [7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += w[i] * (d[i] + d[i + 6]);
  let m = 11 - (sum % 11);
  if (m > 9) m = 0;
  return s + m;
}

const IME_M = ['Milan', 'Nikola', 'Stefan', 'Marko', 'Luka', 'Petar', 'Dušan', 'Aleksa', 'Filip', 'Vuk', 'Ognjen', 'Lazar'];
const IME_Z = ['Ana', 'Jelena', 'Ivana', 'Milica', 'Sara', 'Teodora', 'Marija', 'Katarina', 'Nevena', 'Tamara', 'Jovana', 'Sofija'];
const PREZ = ['Petrović', 'Jovanović', 'Nikolić', 'Ilić', 'Marković', 'Đorđević', 'Stojanović', 'Pavlović', 'Popović', 'Lukić', 'Simić', 'Kostić'];
const OPSTINE = ['Žabari', 'Bor', 'Zemun', 'Kladovo', 'Senta', 'Novi Sad', 'Niš-Medijana', 'Kragujevac', 'Užice', 'Vranje', 'Negotin', 'Pančevo', 'Šabac', 'Leskovac'];
const DAJU = ['Vračar', 'Novi Beograd', 'Zvezdara', 'Stari grad', 'Novi Sad', 'Niš-Medijana', 'Kragujevac', 'Čačak', 'Subotica', 'Zrenjanin', 'Valjevo', 'Kraljevo'];
const FUN = ['ČBO', 'ČBO', 'Uzorak'], PRI = ['Visok', 'Srednji', 'Nizak'], GL = ['Žrtvuju glasove', 'Glasaju pa putuju', 'Prebacuju glasanje'];
const OBUKA = ['Online', 'Online i Malverzacije', 'Malverzacije', ''];
const NAPOMENE = ['', '', 'Potrebni za BM u selima, smeštaj obezbeđen.', 'Rezerva ako neko otkaže.', 'Dolazak dan ranije.', 'Prednost onima sa prevozom.'];

const now = new Date().toISOString();
const muni = n => `(SELECT id FROM municipalities WHERE name = ${q(n)})`;
const sql = ["DELETE FROM slots;", "DELETE FROM requests;"];
let rq = 0, sl = 0, bbb = 100;
for (const op of OPSTINE) {
  const nReq = 1 + Math.floor(rnd() * 3);
  for (let i = 0; i < nReq; i++) {
    const id = 'demo' + (++rq);
    const trazeno = 2 + Math.floor(rnd() * 9);
    sql.push(`INSERT INTO requests (id, municipality_id, function, priority, voting, note, created_by, created_at, updated_by, updated_at)
      VALUES (${q(id)}, ${muni(op)}, ${q(pick(FUN))}, ${q(pick(PRI))}, ${q(pick(GL))}, ${q(pick(NAPOMENE))}, 'admin@primer.rs', ${q(now)}, 'admin@primer.rs', ${q(now)});`);
    const filled = Math.floor(rnd() * (trazeno + 1));
    for (let s = 1; s <= trazeno; s++) {
      const sid = 'ds' + (++sl);
      if (s > filled) {
        sql.push(`INSERT INTO slots (id, request_id, seq, status, updated_by, updated_at) VALUES (${q(sid)}, ${q(id)}, ${s}, 'Otvoren', 'admin@primer.rs', ${q(now)});`);
        continue;
      }
      const z = rnd() < 0.5;
      const ime = pick(z ? IME_Z : IME_M), prez = pick(PREZ);
      let giver = pick(DAJU);
      if (giver === op) giver = 'Vračar';
      const r = rnd();
      const j = r < 0.1 ? null : r < 0.15 ? '12345678' + String(10000 + (++bbb)).slice(-5) : jmbg(1 + Math.floor(rnd() * 28), 1 + Math.floor(rnd() * 12), 1960 + Math.floor(rnd() * 45), 71, z ? 500 + (++bbb % 499) : (++bbb % 499));
      const tel = rnd() < 0.08 ? '' : rnd() < 0.06 ? '064 12' : '+3816' + Math.floor(10000000 + rnd() * 89999999);
      sql.push(`INSERT INTO slots (id, request_id, seq, status, giver_municipality_id, filled_by, filled_at, first_name, last_name, jmbg, residence_place, residence_address, phone, email, training, own_accommodation, own_transport, contacted, comment, updated_by, updated_at)
        VALUES (${q(sid)}, ${q(id)}, ${s}, 'Popunjen', ${muni(giver)}, 'admin@primer.rs', ${q(now)}, ${q(ime)}, ${q(prez)}, ${q(j)}, ${q(giver)}, ${q('Ulica ' + (1 + Math.floor(rnd() * 90)))}, ${q(tel)},
        ${q(rnd() < 0.8 ? (ime + '.' + prez).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj') + '@gmail.com' : '')}, ${q(pick(OBUKA))}, ${q(pick(['Da', 'Ne', null]))}, ${q(pick(['Da', 'Ne', null]))},
        ${rnd() < 0.5 ? 1 : 0}, ${q(rnd() < 0.2 ? 'Javio se, dolazi.' : '')}, 'admin@primer.rs', ${q(now)});`);
    }
  }
}

mkdirSync('.wrangler', { recursive: true });
const file = '.wrangler/seed-demo.sql';
writeFileSync(file, sql.join('\n'));
try {
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'uvoz-izvoz-cbo', '--local', '--file', file], { stdio: ['ignore', 'ignore', 'inherit'], shell: true });
} finally { unlinkSync(file); }
console.log(`Lokalna baza: ${rq} zahteva, ${sl} mesta.`);

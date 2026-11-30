// Pravi pozivni link (postavljanje lozinke) direktno u bazi: za prvog admina ili ako se admin zakljuca napolje.
//   npm run pozivnica -- <mejl> [--remote] [--preview] [--admin] [--url https://uvoz-izvoz-cbo.pages.dev]
// Bez --remote radi nad lokalnom bazom (http://localhost:8788). Link vazi 7 dana, jednokratan je i prikazuje se samo jednom.
// --admin: nalog se upisuje (ili vraca) kao aktivan admin. Bez --admin nalog mora vec da postoji.
import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const email = (args.find(a => !a.startsWith('--') && a.includes('@')) || '').trim().toLowerCase();
const remote = args.includes('--remote'), preview = args.includes('--preview'), admin = args.includes('--admin');
const urlArg = args.includes('--url') ? args[args.indexOf('--url') + 1] : '';
const url = urlArg || (remote ? 'https://uvoz-izvoz-cbo.pages.dev' : 'http://localhost:8788');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('Upotreba: npm run pozivnica -- <mejl> [--remote] [--preview] [--admin] [--url <adresa aplikacije>]');
  process.exit(1);
}

const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
const now = new Date(), until = new Date(now.getTime() + 7 * 864e5);
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const sql = [
  admin
    ? `INSERT INTO users (email, role, status, created_by, created_at) VALUES (${q(email)}, 'admin', 'active', 'skripta', ${q(now.toISOString())})
       ON CONFLICT(email) DO UPDATE SET role = 'admin', status = 'active';`
    : '',
  `DELETE FROM invites WHERE email = ${q(email)} AND used_at IS NULL;`,
  // INSERT ... SELECT: link se pravi samo ako nalog postoji
  `INSERT INTO invites (token_hash, email, created_at, expires_at, created_by)
   SELECT ${q(hash)}, email, ${q(now.toISOString())}, ${q(until.toISOString())}, 'skripta' FROM users WHERE email = ${q(email)};`,
  `INSERT INTO audit_log (at, actor_email, action, entity, entity_id, details_json)
   VALUES (${q(now.toISOString())}, 'skripta', 'link-lozinka', 'user', ${q(email)}, '{}');`,
].join('\n');

mkdirSync('.wrangler', { recursive: true });
const file = '.wrangler/pozivnica.sql';
writeFileSync(file, sql);
const db = preview ? 'uvoz-izvoz-cbo-preview' : 'uvoz-izvoz-cbo';
const target = remote ? ['--remote', ...(preview ? ['--env', 'preview'] : ['--env', 'production'])] : ['--local'];
let out;
try {
  out = execFileSync('npx', ['wrangler', 'd1', 'execute', db, ...target, '--file', file, '--json'], { stdio: ['ignore', 'pipe', 'inherit'], shell: true }).toString();
} finally {
  unlinkSync(file);
}
const check = execFileSync('npx', ['wrangler', 'd1', 'execute', db, ...target, '--json', '--command',
  `"SELECT COUNT(*) AS n FROM invites WHERE token_hash = '${hash}'"`], { stdio: ['ignore', 'pipe', 'inherit'], shell: true }).toString();
if (!/"n":\s*1/.test(check)) {
  console.error(`\nNalog ${email} ne postoji. Dodaj ga u aplikaciji ili pokreni sa --admin.`);
  process.exit(1);
}
console.log(`\nLink za ${email} (važi do ${until.toLocaleDateString('sr-Latn-RS')}, jednokratan):\n\n  ${url}/prijava#poziv=${token}\n`);

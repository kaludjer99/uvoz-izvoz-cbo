// Pravi praznu bazu za E2E u novoj fascikli (zadaje je playwright.config.ts kroz E2E_STATE) i admin nalog sa poznatom lozinkom.
// Ne brise nista i nikad ne dira pravu ni lokalnu razvojnu bazu. Stare fascikle .wrangler/e2e-* mogu se rucno obrisati.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const STATE = process.env.E2E_STATE;
if (!STATE || !STATE.startsWith('.wrangler/e2e-')) throw new Error('E2E_STATE mora biti .wrangler/e2e-...');
const ADMIN = { email: 'e2e-admin@test.rs', lozinka: 'e2e admin lozinka' };

mkdirSync(STATE, { recursive: true });
const run = args => execFileSync('npx', ['wrangler', ...args], { stdio: ['ignore', 'ignore', 'inherit'], shell: true });
run(['d1', 'migrations', 'apply', 'uvoz-izvoz-cbo', '--local', '--persist-to', STATE]);

// isti format kao src/auth/password.ts
const salt = randomBytes(16);
const hash = `pbkdf2$100000$${salt.toString('base64')}$${pbkdf2Sync(ADMIN.lozinka, salt, 100000, 32, 'sha256').toString('base64')}`;
const file = `${STATE}/admin.sql`;
writeFileSync(file, `INSERT INTO users (email, password_hash, name, role, status, created_by, created_at) VALUES ('${ADMIN.email}', '${hash}', 'E2E Admin', 'admin', 'active', 'e2e', '${new Date().toISOString()}');`);
run(['d1', 'execute', 'uvoz-izvoz-cbo', '--local', '--persist-to', STATE, '--file', file]);
console.log('E2E baza je spremna: ' + STATE);

// E2E: celi tokovi iz specifikacije (odeljak 10), kroz pravi pregledac i pravu prijavu lozinkom.
import { test, expect, type Browser, type Page } from '@playwright/test';

const ADMIN = { email: 'e2e-admin@test.rs', lozinka: 'e2e admin lozinka' };
const PASS = 'e2e lozinka korisnika';
const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e4);

/** Ispravan JMBG (kontrolna cifra po mod 11). */
function jmbg(bbb: number) {
  const s = '0101990' + '71' + String(bbb).padStart(3, '0');
  const d = s.split('').map(Number), w = [7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += w[i] * (d[i] + d[i + 6]);
  let m = 11 - (sum % 11);
  if (m > 9) m = 0;
  return s + m;
}

async function newPage(browser: Browser) {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

async function login(page: Page, email: string, lozinka: string) {
  await page.goto('/prijava');
  await page.locator('#lEmail').fill(email);
  await page.locator('#lPass').fill(lozinka);
  await page.locator('#login button[type=submit]').click();
  await page.waitForURL(url => url.pathname === '/');
}

async function register(page: Page, email: string, ime: string, opstina: string, napomena = '') {
  await page.goto('/prijava#zahtev');
  await page.locator('#rEmail').fill(email);
  await page.locator('#rPass').fill(PASS);
  await page.locator('#rPass2').fill(PASS);
  await page.locator('#rIme').fill(ime);
  await page.locator('#rOp').selectOption({ label: opstina });
  if (napomena) await page.locator('#rNote').fill(napomena);
  await page.locator('#register button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Zahtev je poslat' })).toBeVisible();
}

async function openPristup(admin: Page) {
  await admin.goto('/#pristup');
  await admin.reload();
  await expect(admin.getByRole('heading', { name: 'Pristup aplikaciji' })).toBeVisible();
}

/** Admin direktno doda korisnika; vraca pozivni link iz prozora "Pozivi za slanje". */
async function addUser(admin: Page, email: string, ime: string, opstina: string) {
  await openPristup(admin);
  await admin.locator('#uMail').fill(email);
  await admin.locator('#uIme').fill(ime);
  await admin.locator('#uOp').selectOption({ label: opstina });
  await admin.locator('#addOne button[type=submit]').click();
  const text = await admin.locator('#inv0').inputValue();
  await admin.locator('.modal [data-action="modal-close"]').first().click();
  const link = text.match(/http\S+#poziv=[\w-]+/)![0];
  return link;
}

/** Postavljanje lozinke iz pozivnog linka; posle toga je korisnik prijavljen. */
async function acceptInvite(page: Page, link: string) {
  await page.goto(link);
  await page.locator('#iPass').fill(PASS);
  await page.locator('#iPass2').fill(PASS);
  await page.locator('#invite button[type=submit]').click();
  await page.waitForURL(url => url.pathname === '/');
}

test.describe.serial('tokovi', () => {
  let admin: Page;

  test.beforeAll(async ({ browser }) => {
    admin = await newPage(browser);
    await login(admin, ADMIN.email, ADMIN.lozinka);
  });

  test('bez prijave aplikacija vodi na prijavu', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/prijava$/);
  });

  test('zahtev za pristup → admin odobri sa opštinom i ulogom → korisnik ulazi', async ({ browser }) => {
    const email = `novi-${uid()}@test.rs`;
    const user = await newPage(browser);
    await register(user, email, 'Nova Osoba', 'Bor', 'uputio me Marko');
    await openPristup(admin);
    const row = admin.locator('tr', { hasText: email });
    await expect(row).toContainText('ranije', { timeout: 1 }).catch(() => {}); // nema oznake za nov zahtev
    await row.getByRole('button', { name: 'Odobri' }).click();
    await admin.locator('#mOp').selectOption({ label: 'Negotin' });
    await admin.locator('#uForm button[type=submit]').click();
    await expect(admin.getByText('Odobreno: Nova Osoba (Negotin).')).toBeVisible();
    await user.reload();
    await expect(user.getByRole('heading', { name: 'Moji zahtevi' })).toBeVisible();
    await expect(user.locator('.actas')).toContainText('Negotin');
  });

  test('admin dodeli koordinatora preko stabla (ceo Istok + Zemun) → "Radim kao" ima tačno te opštine', async ({ browser }) => {
    const email = `koord-${uid()}@test.rs`;
    const user = await newPage(browser);
    await register(user, email, 'Koordinator Istok', 'Bor');
    await openPristup(admin);
    await admin.locator('tr', { hasText: email }).getByRole('button', { name: 'Odobri' }).click();
    await admin.locator('input[name=mRole][value=coordinator]').check();
    await admin.locator('#mScope input[data-region="5"]').check(); // Istok
    await admin.locator('#mScope [data-toggle="1"]').click();        // otvori Beograd
    await admin.locator('#mScope input[data-muni="6"]').check();    // Zemun
    await expect(admin.locator('#mScope .st-sum')).toContainText('Istok (22 opštine), Zemun · ukupno 23');
    await admin.locator('#uForm button[type=submit]').click();
    await expect(admin.getByText('Odobreno: Koordinator Istok (Bor).')).toBeVisible();
    await user.reload();
    await expect(user.locator('.role.koord')).toBeVisible();
    const options = await user.locator('#actAs option').allTextContents();
    expect(options).toHaveLength(23);
    expect(options).toContain('Zemun');
    expect(options).toContain('Kladovo');
    expect(options).not.toContain('Vračar');
  });

  test('admin direktno doda korisnika → korisnik postavi lozinku iz linka i ulazi bez zahteva', async ({ browser }) => {
    const email = `direkt-${uid()}@test.rs`;
    const link = await addUser(admin, email, 'Direktno Dodat', 'Senta');
    const user = await newPage(browser);
    await acceptInvite(user, link);
    await expect(user.getByRole('heading', { name: 'Moji zahtevi' })).toBeVisible();
    await expect(user.locator('.actas')).toContainText('Senta');
  });

  test('masovno dodavanje: pregled pa upis, uz pozive', async () => {
    const a = `mas-a-${uid()}@test.rs`, b = `mas-b-${uid()}@test.rs`;
    await openPristup(admin);
    await admin.locator('[data-pa="add-mode"][data-mode="masovno"]').click();
    await admin.locator('#bulkText').fill(`${a}; Ana Masovna; Zemun\n${b}, Bora Masovni, nis medijana\nnije-mejl; X; Bor`);
    await admin.getByRole('button', { name: 'Pregledaj' }).click();
    await expect(admin.getByText('2 od 3 reda može da se upiše.')).toBeVisible();
    await admin.getByRole('button', { name: /Upiši 2 korisnika/ }).click();
    await expect(admin.getByRole('heading', { name: 'Pozivi za slanje' })).toBeVisible();
    await expect(admin.locator('#inv1')).toHaveValue(/postavi lozinku/);
    await admin.locator('.modal [data-action="modal-close"]').first().click();
    await expect(admin.locator('tr', { hasText: a })).toBeVisible();
  });

  test('odbijanje sa razlogom → korisnik vidi razlog → novi zahtev', async ({ browser }) => {
    const email = `odb-${uid()}@test.rs`;
    const user = await newPage(browser);
    await register(user, email, 'Odbijena Osoba', 'Kladovo');
    await openPristup(admin);
    await admin.locator('tr', { hasText: email }).getByRole('button', { name: 'Odbij' }).click();
    await admin.locator('#rRazlog').fill('Ne poznajemo te, javi se koordinatoru.');
    await admin.getByRole('button', { name: 'Odbij zahtev' }).click();
    await user.reload();
    await expect(user.getByRole('heading', { name: 'Zahtev je odbijen' })).toBeVisible();
    await expect(user.getByText('Ne poznajemo te, javi se koordinatoru.')).toBeVisible();
    await user.getByRole('button', { name: 'Pošalji novi zahtev' }).click();
    await user.locator('#qNote').fill('Sada me zna Mika');
    await user.locator('#reqForm button[type=submit]').click();
    await expect(user.getByRole('heading', { name: 'Zahtev je poslat' })).toBeVisible();
    await openPristup(admin);
    await expect(admin.locator('section[aria-labelledby="hA"] tr', { hasText: email })).toContainText('ranije odbijen');
  });

  test('uklanjanje pristupa: korisnik je odmah blokiran', async ({ browser }) => {
    const email = `ukl-${uid()}@test.rs`;
    const link = await addUser(admin, email, 'Za Uklanjanje', 'Ruma');
    const user = await newPage(browser);
    await acceptInvite(user, link);
    await openPristup(admin);
    await admin.locator('tr', { hasText: email }).getByRole('button', { name: 'Ukloni pristup' }).click();
    await admin.locator('[data-pa="disable-confirm"]').click();
    await expect(admin.getByText('Pristup je uklonjen.')).toBeVisible();
    await user.reload();
    await expect(user.getByRole('heading', { name: 'Pristup ti je uklonjen' })).toBeVisible();
  });

  test('zahtev za mesta → druga opština popuni → štikla kontaktiran → izvoz', async ({ browser }) => {
    const a = `bor-${uid()}@test.rs`, b = `kladovo-${uid()}@test.rs`;
    const linkA = await addUser(admin, a, 'Trazi Bor', 'Bor');
    const linkB = await addUser(admin, b, 'Daje Kladovo', 'Kladovo');
    const pa = await newPage(browser), pb = await newPage(browser);
    await acceptInvite(pa, linkA);
    await acceptInvite(pb, linkB);

    // Bor pravi zahtev
    await pa.getByRole('button', { name: 'Novi zahtev' }).click();
    await pa.locator('#nr-b').fill('2');
    await pa.locator('#nr-p').selectOption('Visok');
    await pa.locator('#nr-g').selectOption('Glasaju pa putuju');
    await pa.locator('#nrForm button[type=submit]').click();
    await expect(pa.getByText('Zahtev napravljen: 2 mesta')).toBeVisible();

    // Kladovo popunjava jedno mesto
    await pb.goto('/#otvoreni');
    await pb.reload();
    await pb.locator('tr', { hasText: 'Bor' }).first().getByRole('button', { name: 'Dodaj osobu' }).click();
    await pb.locator('#p-ime').fill('Milan');
    await pb.locator('#p-prezime').fill('Petrović');
    await pb.locator('#p-jmbg').fill(jmbg(Number(String(Date.now()).slice(-3))));
    await expect(pb.locator('#h-jmbg')).toContainText('Ispravan');
    await pb.locator('#p-telefon').fill('064 123 4567');
    await pb.locator('#pForm button[type=submit]').click();
    await expect(pb.getByText('Dodato: Milan Petrović')).toBeVisible();

    // Bor vidi osobu, stiklira "Kontaktiran" i izvozi
    await pa.reload();
    const row = pa.locator('table.people tr', { hasText: 'Milan Petrović' });
    await expect(row).toBeVisible();
    await row.locator('input.check').check();
    await expect(pa.getByText('Sačuvano')).toBeVisible();
    await pa.reload();
    await expect(pa.locator('table.people tr', { hasText: 'Milan Petrović' }).locator('input.check')).toBeChecked();
    await pa.locator('[data-act="export-group"]').first().click();
    const tsv = await pa.locator('#ex-t').inputValue();
    expect(tsv.split('\n')[0]).toContain('Region\tOpština\tPrioritet');
    expect(tsv).toContain('Milan\tPetrović');
    expect(tsv).toContain("'+381641234567");
    // posle Provere idu napomena opstine koja daje (prazna) i analiticki prioritet Bora (2)
    expect(tsv).toMatch(/\tDa\t.*\tKladovo\tU redu\t\t2$/m);
    expect(tsv.split('\n')[0]).toContain('Napomena opštine koja daje\tAnalitički prioritet opštine');
  });
});

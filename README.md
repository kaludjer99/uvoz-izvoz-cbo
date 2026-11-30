# Uvoz/izvoz kontrolora

Web aplikacija za razmenu kontrolora (ČBO, Uzorak) između opština. Zamenjuje Google Apps Script aplikaciju iz `reference/apps-script/`.

Radi na Cloudflare-u: **Pages** (stranice), **Pages Functions** (API i prijava) i **D1** (baza).

> Ovo je radna verzija README-a. Potpuno uputstvo korak po korak (Cloudflare nalog, deploy, prvi korisnici, uvoz, rezervne kopije) dolazi u fazi 8.

## Lokalni razvoj

Potrebno: Node 20+.

```
npm install
cp .dev.vars.example .dev.vars
npm run db:local          # migracije i opštine u lokalnu bazu
npm run dev               # http://localhost:8788
```

- Sa `DEV_AUTH_EMAIL` u `.dev.vars` prijava se preskače i radiš kao taj nalog. Radi **samo** uz `ENVIRONMENT=development` i samo na `localhost`-u. Ako se `DEV_AUTH_EMAIL` pojavi u bilo kom drugom okruženju, server odbija sve zahteve.
- Za pravu prijavu zakomentariši `DEV_AUTH_EMAIL` i napravi link za lozinku: `npm run pozivnica -- admin@primer.rs --admin`.

## Cloudflare (produkcija)

- Pages projekat `uvoz-izvoz-cbo` je povezan sa GitHub repoom: svaki push na `main` je nova produkcija (https://uvoz-izvoz-cbo.pages.dev), ostale grane su pregledne adrese.
- Baze: `uvoz-izvoz-cbo` (produkcija) i `uvoz-izvoz-cbo-preview` (pregledne grane). Nove migracije: `npm run db:remote` i `npm run db:preview`.
- Tajna `BOOTSTRAP_ADMINS` (stalni admini, zarezom odvojeni): `npx wrangler pages secret put BOOTSTRAP_ADMINS --project-name uvoz-izvoz-cbo` (i `--env preview`).
- Link za lozinku prvog admina: `npm run pozivnica -- mejl@primer.rs --remote --admin`.
- API nema npm zavisnosti u radu (sopstveni mali ruter u `src/lib/router.ts`), pa Pages ne treba build komandu.

## Testovi

```
npm test          # provera teksta (bez duge crte) + vitest u Workers runtime-u sa pravom D1 bazom
npm run typecheck
```

## Struktura

```
functions/_middleware.ts   Origin provera, bezbednosna zaglavlja, preusmerenje na /prijava (sve stranice i API)
functions/api/[[route]].ts  /api/* ide u Hono aplikaciju
src/app.ts                 API: okruženje, Origin, korisnik iz sesije, rute
src/auth/                  lozinke (PBKDF2), sesije, pozivni linkovi
src/authz/                 ko je korisnik, status i uloga
src/routes/                rute API-ja
migrations/                šema baze i opštine
public/                    stranice (vanilla JS), public/shared/ koriste i server i pregledač
scripts/                   pozivni link, generisanje seed-a, provera teksta
test/                      testovi
```

## Prijava

Isto kao u projektu mapa-trenera: mejl i lozinka. Lozinka se nikad ne čuva, samo PBKDF2-SHA256 heš (100.000 iteracija, posebna so). Sesija je nasumičan token u kolačiću `HttpOnly`, `Secure`, `SameSite=Lax`, a u bazi je samo njegov SHA-256. Pozivni link za lozinku važi 7 dana i jednokratan je. Posle 5 pogrešnih pokušaja za isti mejl (ili 20 sa iste IP adrese) prijava se blokira na 15 minuta.

# Uvoz/izvoz kontrolora

Web aplikacija za razmenu kontrolora (ČBO, Uzorak) između opština. Opština kojoj trebaju ljudi pravi **zahtev**, druge opštine **popunjavaju mesta**. Zamenjuje Google Apps Script aplikaciju iz `reference/apps-script/`.

Radi na Cloudflare-u: **Pages** (stranice), **Pages Functions** (API i prijava) i **D1** (baza). Produkcija: https://uvoz-izvoz-cbo.pages.dev

Šta je iz stare aplikacije gde u novoj, funkcija po funkcija: [docs/MAPIRANJE.md](docs/MAPIRANJE.md).

Sadržaj:
1. [Šta treba unapred](#1-šta-treba-unapred)
2. [Baza: pravljenje, migracije, opštine](#2-baza-pravljenje-migracije-opštine)
3. [Prijava: kako radi i kako se podešava](#3-prijava-kako-radi-i-kako-se-podešava)
4. [Tajne i promenljive](#4-tajne-i-promenljive)
5. [Deploy](#5-deploy)
6. [Prvi ulazak i prvi korisnici](#6-prvi-ulazak-i-prvi-korisnici)
7. [Kako izgleda za korisnika (za slanje ljudima)](#7-kako-izgleda-za-korisnika-za-slanje-ljudima)
8. [Uvoz iz stare Google tabele](#8-uvoz-iz-stare-google-tabele)
9. [Rezervne kopije i vraćanje baze](#9-rezervne-kopije-i-vraćanje-baze)
10. [Mejl obaveštenja](#10-mejl-obaveštenja)
11. [Česti problemi](#11-česti-problemi)
12. [Za programere: lokalni razvoj i testovi](#12-za-programere-lokalni-razvoj-i-testovi)

---

## 1. Šta treba unapred

- **Cloudflare nalog** (besplatan je dovoljan): https://dash.cloudflare.com/sign-up
- **GitHub nalog** sa ovim repoom (Cloudflare Pages ga povlači i objavljuje).
- **Node.js 20 ili noviji**: https://nodejs.org (izaberi "LTS").
- **wrangler** (Cloudflare alat) dolazi sa projektom: posle `npm install` pokreće se kao `npx wrangler`.
- Opciono: sopstveni domen (npr. `kontrolori.primer.rs`). Bez njega aplikacija radi na `*.pages.dev`.

Jednom, na svom računaru:
```
git clone https://github.com/kaludjer99/uvoz-izvoz-cbo.git
cd uvoz-izvoz-cbo
npm install
npx wrangler login
```
`wrangler login` otvara pregledač i traži dozvolu za tvoj Cloudflare nalog.

## 2. Baza: pravljenje, migracije, opštine

Aplikacija koristi dve D1 baze: jednu za produkciju i jednu za pregledne grane (da probe ne diraju prave podatke).

1. Napravi baze (samo prvi put):
   ```
   npx wrangler d1 create uvoz-izvoz-cbo
   npx wrangler d1 create uvoz-izvoz-cbo-preview
   ```
2. Svaka komanda ispiše `database_id`. Upiši ih u `wrangler.toml`: prvi u `[[env.production.d1_databases]]`, drugi u `[[env.preview.d1_databases]]`. Gornji `[[d1_databases]]` ostaje `00000000-...`: to je lokalna baza za razvoj.
3. Napravi tabele i upiši regione i opštine (šest regiona, 168 opština):
   ```
   npm run db:remote
   npm run db:preview
   ```
   Isto se pokreće i kad kasnije stigne nova migracija (nova datoteka u `migrations/`).

Posle se sve menja u aplikaciji, **Podešavanja** (samo admin):
- **Pravila:** prijem novih zahteva za pristup (otvoren ili zatvoren), da li koordinatori odobravaju zahteve, najveći broj mesta u jednom zahtevu.
- **Liste vrednosti:** funkcije, mogućnosti glasanja, nivoi obuke. Preimenovanje menja i postojeće podatke; uklonjena vrednost ostaje u starim podacima. Prioriteti su fiksni.
- **Regioni i opštine:** dodavanje, preimenovanje, premeštanje, deaktivacija i veza sa mapom ("Ime na mapi").
- **Dnevnik izmena:** ko je šta menjao, sa pretragom.
- **Rezervna kopija:** pun izvoz baze (JSON).

## 3. Prijava: kako radi i kako se podešava

Prijava je **mejl + lozinka**, isto kao u projektu mapa-trenera. Ne treba nikakav spoljni servis ni OAuth klijent.

- Lozinka se nikad ne čuva: u bazi je samo PBKDF2-SHA256 heš (100.000 iteracija, posebna so za svaku lozinku).
- Posle prijave sesija je nasumičan token u kolačiću (`HttpOnly`, `Secure`, `SameSite=Lax`), a u bazi je samo njegov SHA-256. Sesija važi 14 dana i produžava se dok se koristi.
- Nalog bez lozinke dobija **pozivni link** (`/prijava#poziv=...`): važi 7 dana, može se iskoristiti jednom, i preko njega osoba postavi lozinku i odmah je prijavljena.
- Posle 5 pogrešnih pokušaja za isti mejl (ili 20 sa iste IP adrese) prijava se blokira na 15 minuta.
- **Promena lozinke:** meni naloga (krug sa ikonicom gore desno) → **Promeni lozinku**. Traži se trenutna lozinka; posle promene se na svim drugim uređajima treba ponovo prijaviti.
- **Zaboravljena lozinka?** na stranici za prijavu: zahtev stiže adminu (ili koordinatoru te opštine) na karticu **Pristup**, a on pravi novi link (ikonica ključa).
- Mejl se ne potvrđuje (aplikacija ne šalje mejlove). Zato uz svaki zahtev za pristup piše "mejl nije potvrđen": odobravaj samo ljude koje prepoznaješ.

Na novom domenu ne treba ništa posebno podešavati: prijava radi na svakoj adresi na kojoj radi aplikacija.

## 4. Tajne i promenljive

| Ime | Gde | Šta je |
|---|---|---|
| `BOOTSTRAP_ADMINS` | tajna (produkcija i preview) | Mejlovi (zarezom odvojeni) koji su **uvek** aktivni admini. Ne mogu se ukloniti ni degradirati iz aplikacije. |
| `ENVIRONMENT` | `wrangler.toml` | `production`, `preview` ili `development` (lokalno). |
| `COORDINATOR_CAN_APPROVE` | `wrangler.toml` | Početna vrednost pravila "Koordinatori odobravaju". Posle se menja u aplikaciji (Podešavanja → Pravila). |
| `WRITE_LIMIT_PER_MIN` | opciono | Najviše izmena u minuti po korisniku (podrazumevano 120). |
| `DEV_AUTH_EMAIL` | samo `.dev.vars` lokalno | Preskače prijavu. Ako se pojavi bilo gde osim lokalnog razvoja, server odbija sve zahteve. |

Postavljanje tajne:
```
npx wrangler pages secret put BOOTSTRAP_ADMINS --project-name uvoz-izvoz-cbo
npx wrangler pages secret put BOOTSTRAP_ADMINS --project-name uvoz-izvoz-cbo --env preview
```
Komanda pita za vrednost; upiši npr. `tvoj@gmail.com`. Tajne se nikad ne upisuju u repo.

## 5. Deploy

**Prvi put** (jednom, u Cloudflare panelu):
1. https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Izaberi repo `uvoz-izvoz-cbo`, granu `main`.
3. Build podešavanja: **Framework preset: None**, **Build command: prazno**, **Build output directory: `public`**. (Sve ostalo čita iz `wrangler.toml`.)
4. **Save and Deploy**.

**Posle toga** svaki `git push` na `main` je nova produkcija za minut-dva. Ostale grane dobijaju preglednu adresu `https://<grana>.uvoz-izvoz-cbo.pages.dev` (sa preview bazom).

Ručni deploy bez GitHub-a: `npm run deploy`.

**Sopstveni domen:** Pages projekat → **Custom domains** → **Set up a custom domain** → upiši domen i prati uputstvo (Cloudflare sam podesi DNS ako je domen kod njega).

## 6. Prvi ulazak i prvi korisnici

1. Napravi sebi link za lozinku (mejl mora biti i u `BOOTSTRAP_ADMINS`):
   ```
   npm run pozivnica -- tvoj@gmail.com --remote --admin
   ```
   Otvori ispisani link, postavi lozinku i ulaziš kao admin.
2. **Dodaj korisnike** na kartici **Pristup → Dodaj korisnike**:
   - **Jedan po jedan:** mejl, ime, opština, uloga (korisnik, koordinator, admin). Za koordinatora se štiklira nadležnost: ceo region ili pojedinačne opštine.
   - **Masovno:** nalepi spisak red po red, `mejl; ime; opština` ili `mejl, ime, opština`. Pre upisa vidiš pregled (nepoznate opštine sa predlogom, duplikati, postojeći nalozi), pa potvrdiš.
3. Posle dodavanja dobijaš **tekst poziva za kopiranje** sa ličnim linkom za svaku osobu. Pošalji ga Telegramom, WhatsApp-om ili SMS-om. Link važi 7 dana; ako istekne, napravi novi (ikonica ključa u tabeli korisnika).
4. Ljudi mogu i sami da **zatraže pristup** (dugme na stranici za prijavu); zahtev se pojavi na kartici **Pristup** (broj na kartici), a ti ga odobriš ili odbiješ.

**Sa telefona:** kartica **Pristup** je prilagođena telefonu: zahtevi na čekanju su kartice sa krupnim dugmadima **Odobri** i **Odbij**, a posle dodavanja korisnika dugme **Pošalji** otvara deljenje (Telegram, WhatsApp, SMS) sa gotovim tekstom poziva. Na svim ostalim ekranima traka na vrhu pokazuje koliko zahteva čeka odobrenje. Na telefonu su kartice u donjoj traci sa ikonicama (Zahtevi, Traže, Dajemo, Pregled, Pristup, Postavke), a brojevi stoje na ikonicama.

**Tabele:** klik na zaglavlje kolone sortira rastuće, ponovni klik opadajuće (strelica pokazuje smer, prazna polja su uvek na kraju). Ivica kolone u zaglavlju se prevlači da se kolona proširi ili suzi; širine se pamte u pregledaču, a dupli klik na ivicu ih vraća. Tekst koji ne stane skraćuje se sa tri tačke, a ceo se vidi kad se pređe mišem.

**Osoba u Mojim zahtevima:** klik na ime ili red otvara prozor sa svim podacima (kontakt, lični podaci, angažovanje, ko je predložio, komentar), sa dugmadima Pozovi, Kopiraj broj, komentar i oznaka kontakta.

**Analitički prioritet:** svaka opština ima analitički prioritet iz tabele PRIORITIZACIJA 2026 (1 najviši, 5 najniži; u opisu su ponderisan prosek i ukupan broj BM). Vidi se pored prioriteta koji bira opština u kartici Kome trebaju ljudi, u Mojim zahtevima i u izvozu. Admin ga menja u Podešavanjima → Opštine.

**Osoba:** ime, prezime i telefon su obavezni. Opština koja daje može uz osobu da upiše napomenu za opštinu koja će je zvati (ikonica uz ime, prozor sa podacima, izvoz). Opština koja daje ljude u kartici **Ljudi koje dajemo** vidi da li ju je opština koja ih prima kontaktirala i njen komentar (ikonica sa opisom kad se pređe mišem).

**Uloge:**
- **Korisnik:** radi u ime svoje opštine.
- **Koordinator:** bira opštinu iz svoje nadležnosti u polju **Radim kao**; odobrava zahteve za pristup i dodaje ili uklanja obične korisnike u svojoj nadležnosti.
- **Admin:** sve, uključujući uloge, nadležnost, Podešavanja i pun izvoz baze.

## 7. Kako izgleda za korisnika (za slanje ljudima)

> **Uvoz/izvoz kontrolora** služi da opštine razmenjuju kontrolore.
> 1. Otvori https://uvoz-izvoz-cbo.pages.dev i klikni **Zatraži pristup**. Upiši mejl, lozinku, ime i opštinu u čije ime radiš.
> 2. Kad te odobri koordinator ili admin, samo se prijavi. (Ako si dobio lični link, otvori ga i postavi lozinku: odmah ulaziš.)
> 3. **Moji zahtevi:** zahtevi tvoje opštine. **+ Novi zahtev** kad vam trebaju ljudi. Štikliraj **Kontaktiran** kad se javite osobi.
> 4. **Kome trebaju ljudi:** mapa i spisak opština kojima fale ljudi. **Dodaj osobu** upisuje čoveka kog vaša opština šalje. Ko prvi upiše, njegovo je mesto.
> 5. **Ljudi koje dajemo:** ispravi podatke ili povuci osobu.
> 6. Lozinku menjaš u meniju naloga (gore desno) → **Promeni lozinku**.
> 7. Zaboravio si lozinku? Na stranici za prijavu klikni **Zaboravljena lozinka?** i javi se koordinatoru.

## 8. Uvoz iz stare Google tabele

Uvoz starih podataka (faza 7 iz specifikacije) **trenutno nije napravljen** jer nije bio potreban. Ako zatreba: izvoz listova `Zahtevi` i `Korisnici` kao CSV, pa uvoz uz pregled pre upisa (vidi `reference/PROMPT.md`, odeljak 9).

## 9. Rezervne kopije i vraćanje baze

- **D1 Time Travel** (automatski, bez podešavanja): baza se može vratiti na bilo koji trenutak u poslednjih 30 dana.
  ```
  npx wrangler d1 time-travel info uvoz-izvoz-cbo --env production
  npx wrangler d1 time-travel restore uvoz-izvoz-cbo --env production --timestamp=2026-12-01T18:00:00Z
  ```
  Prva komanda pokazuje trenutno stanje (bookmark). Druga vraća bazu na zadati trenutak (UTC). **Vraćanje briše sve izmene posle tog trenutka**, pa pre toga napravi i izvoz (ispod).
- **Izvoz cele baze iz aplikacije:** Podešavanja → **Pun izvoz baze (JSON)**. Sadrži sve osim lozinki i sesija. Čuvaj ga bezbedno: ima JMBG-ove i telefone.
- **Izvoz baze u SQL** (sa računara):
  ```
  npx wrangler d1 export uvoz-izvoz-cbo --remote --env production --output kopija.sql
  ```

**Potrošnja D1 (čitanja i upisi):** spisak opština se drži u kešu servera i ponovo čita samo kad se opštine ili regioni promene (okidači u bazi menjaju ključ `_geo_verzija`, migracija 0004). Spisak mesta se čita bez spajanja po redu. Potrošnja se vidi komandom `npx wrangler d1 insights uvoz-izvoz-cbo --env production --sort-by reads --timePeriod 1d`.

## 10. Mejl obaveštenja

Aplikacija **ne šalje mejlove** (svesna odluka). Broj zahteva za pristup na čekanju vidi se na kartici **Pristup**, a pozivi se šalju kopiranjem teksta.

## 11. Česti problemi

- **"Prijava je istekla"**: sesija je istekla ili je nalog uklonjen. Prijavi se ponovo.
- **"Link nije važeći ili je istekao"**: link je već iskorišćen ili je stariji od 7 dana. Napravi novi u **Pristup** (ikonica ključa), ili `npm run pozivnica -- mejl --remote`.
- **Admin se zaključao napolje**: `npm run pozivnica -- tvoj@gmail.com --remote --admin` (mejl iz `BOOTSTRAP_ADMINS` je uvek admin).
- **"Previše pogrešnih pokušaja"**: sačekaj 15 minuta.
- **"Server nije bezbedno podešen"**: negde je postavljen `DEV_AUTH_EMAIL` van lokalnog razvoja. Ukloni tu promenljivu u Pages projektu (Settings → Variables and Secrets).
- **Opština ne može da popuni sopstveni zahtev**: tako je zamišljeno; zahteve popunjavaju druge opštine (admin može sve).
- **Opština se ne boji na mapi**: proveri u Podešavanjima da li ima vezu sa mapom ("nije na mapi").
- **Build na Cloudflare-u pada**: Build command mora biti prazan, a output `public`. API nema npm zavisnosti, pa instalacija paketa nije potrebna.

## 12. Za programere: lokalni razvoj i testovi

```
npm install
cp .dev.vars.example .dev.vars
npm run db:local          # migracije i opštine u lokalnu bazu
npm run seed:demo         # primeri zahteva i ljudi (lokalno)
npm run dev               # http://localhost:8788
```
- Sa `DEV_AUTH_EMAIL` u `.dev.vars` prijava se preskače (samo uz `ENVIRONMENT=development` na `localhost`-u). Za pravu prijavu zakomentariši taj red i pokreni `npm run pozivnica -- admin@primer.rs --admin`.

Testovi:
```
npm test          # provera teksta + jedinični, ovlašćenja, konkurentnost (Workers runtime sa pravom D1)
npm run typecheck
npm run e2e       # Playwright: celi tokovi u pravom pregledaču, nad posebnom praznom bazom
```
Ako `npm test` javi "Timeout starting cloudflare-pool runner", pokreni `npx vitest run --no-file-parallelism` (slabija mašina). E2E pravi novu bazu u `.wrangler/e2e-<vreme>` pri svakom pokretanju; stare fascikle se mogu obrisati.

Struktura:
```
functions/_middleware.ts    Origin provera, bezbednosna zaglavlja, preusmerenje na /prijava
functions/api/[[route]].ts  /api/* ide u API ruter
src/app.ts                  API: okruženje, Origin, korisnik iz sesije, limit izmena, rute
src/lib/router.ts           mali ruter bez zavisnosti
src/auth/                   lozinke (PBKDF2), sesije, pozivni linkovi
src/authz/                  korisnik, nadležnost (effectiveScope), pravila
src/routes/                 prijava, zahtev za pristup, Pristup, zahtevi i mesta, Podešavanja
migrations/                 šema baze i opštine
public/                     stranice (vanilla JS); public/shared/ koriste i server i pregledač
public/data/mapa.json       geometrija opština (iz Mapa.html)
scripts/                    pozivni link, seed, mapa, provera teksta
test/, e2e/                 testovi
```

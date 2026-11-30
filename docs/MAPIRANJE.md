# Stara funkcionalnost → nova aplikacija

Završna provera (faza 9): svaka funkcija i konstanta iz stare Apps Script aplikacije (`reference/apps-script/`) i gde je njen par u novoj aplikaciji. Kolona "Napomena" kaže šta je svesno drugačije.

Oznake: **isto** = isto ponašanje, **zamenjeno** = isti cilj, drugačiji mehanizam (zbog prelaska sa Google tabele na Cloudflare), **nije potrebno** = postojalo je samo zbog Google tabele.

## Code.gs (server)

### Podešavanja i konstante

| Staro | Šta radi | Novo | Napomena |
|---|---|---|---|
| `CONFIG.funkcije, prioriteti, glasanje, obuka, maxMestaPoZahtevu` | liste vrednosti | podrazumevano `public/shared/config.js`; menja se u aplikaciji: Podešavanja → Liste vrednosti i Pravila (`src/lib/settings.ts`, tabela `app_settings`) | prošireno (stara aplikacija: izmena koda) |
| `CONFIG.minGodina` | 18 godina | `checkJmbg` u `public/shared/validators.js` | isto (u staroj aplikaciji je i bila upisana u `checkJmbg`) |
| `CONFIG.formaZaPristup, tabelaZaPristup, listZahtevaPristupa` | Google forma i "Request access" | zahtev za pristup u aplikaciji (`/api/access/register`, ekran "Zatraži pristup") | zamenjeno |
| `TZ` | vremenska zona | vremena se čuvaju u UTC, prikazuju u lokalnom vremenu pregledača (`fmtDate` u `public/js/ui.js`) | zamenjeno |
| `SH` (imena listova) | Zahtevi, Korisnici, Opstine, Log | D1 tabele `requests`/`slots`, `users`, `regions`/`municipalities`, `audit_log` (`migrations/0001_init.sql`) | zamenjeno |
| `FIELDS`, `KEYS` | kolone lista Zahtevi | kolone tabele `slots` i `requests`; redovi za pregledač u istom obliku: `readRows` u `src/routes/requests.ts` | isto (ista imena polja u pregledaču) |
| `PERSON_KEYS` | polja osobe | `cleanPerson` u `src/lib/person.ts`, prozor osobe u `public/js/person.js` | isto; bez broja lične karte i rednog broja, kao što je traženo |
| `ST` (Otvoren, Popunjen, Otkazan) | statusi mesta | `slots.status` sa `CHECK` ograničenjem | isto |
| `OPSTINE_DEFAULT` | 6 regiona, 168 opština | `migrations/0002_seed_regions_municipalities.sql` (pravi ga `scripts/gen-seed-opstine.mjs` iz `Code.gs`) | isto |

### Provere

| Staro | Novo | Napomena |
|---|---|---|
| `checkJmbg` | `checkJmbg` u `public/shared/validators.js` | isto, prepisano doslovno, iste poruke; testovi u `test/unit/validators.test.ts` |
| `normPhone` | `normPhone` (isti fajl) | isto |
| `phoneOk` | `phoneOk` (isti fajl) | isto |
| `emailOk` | `emailOk` (isti fajl) | isto |
| `validatorsSource_`, `include_` | isti fajl se učitava i u pregledaču i na serveru (ES modul) | zamenjeno |
| `cleanPerson_` | `cleanPerson` (`src/lib/person.ts`) + provera duplikata `jmbgOwner`/`failDuplicate` (`src/routes/requests.ts`) + jedinstveni indeks `slots_jmbg` | isto, uz dodatnu zaštitu u bazi |
| `cleanReq_` | `cleanRequest` (`src/lib/person.ts`) | isto |
| `checkOpstina_` | `municipality()` u `src/lib/validate.ts` | isto |
| `checkRegion_` | `normalizeScope()` u `src/authz/scope.ts` | prošireno: nadležnost = regioni i pojedinačne opštine |

### Pomoćne funkcije

| Staro | Novo | Napomena |
|---|---|---|
| `doGet` | `public/index.html` + `functions/_middleware.ts` | zamenjeno |
| `ss_`, `sheet_` | D1 vezivanje `DB` | nije potrebno |
| `now_` | `nowIso` (`src/lib/util.ts`) | isto |
| `me_` | `loadUser` (`src/authz/context.ts`): korisnik iz sesije | zamenjeno (prijava lozinkom umesto Google naloga) |
| `shortId_` | `shortId` (`src/lib/util.ts`) | isto |
| `readRows_` | `readRows` (`src/routes/requests.ts`), `GET /api/state` | isto |
| `writeRow_`, `appendRows_` | SQL `UPDATE`/`INSERT` u `db.batch` | zamenjeno |
| `readUsers_` | tabela `users` | zamenjeno |
| `readOpstine_` | `activeMunicipalities` (`src/lib/validate.ts`), `GET /api/opstine` | isto |
| `log_` | `audit` (`src/lib/audit.ts`), tabela `audit_log`; prikaz: Podešavanja → **Dnevnik izmena** | isto; bez JMBG-a, telefona i adrese |
| `regionOf_` | `JOIN regions` u upitima | isto |
| `ctx_` (ko radi i u ime koje opštine) | `actorOf` + `resolveActAs` (`src/authz/policy.ts`), `effectiveScope` (`src/authz/scope.ts`), zaglavlje `X-Act-As` | prošireno: koordinator sa proizvoljnom nadležnošću |
| `withLock_` | `db.batch` (atomski) i jedna SQL naredba za popunjavanje mesta | zamenjeno; dva istovremena upisa testirana |
| `canEditRequest_` | `canRequester` (`src/routes/requests.ts` i `public/js/state.js`) | isto + koordinator |
| `canEditPerson_` | `canGiver` (isti fajlovi) | isto + koordinator |
| `rememberUrl_`, `tabelaUrl_` | | nije potrebno (bilo je za Google "Request access") |
| `requireAdmin_` | `requireAdmin` (`src/authz/context.ts`) | isto |
| `editors_` | `users.status = 'active'` | zamenjeno (pristup je u bazi, ne u deljenju tabele) |
| `ensureUserHeader_` | | nije potrebno |
| `upsertUser_` | `/api/access-admin/approve`, `/add`, `/update` (`src/routes/admin-users.ts`) | isto |
| `accessSheet_`, `accessCols_`, `readAccess_` | tabela `access_requests` | zamenjeno (bez Google forme) |
| `setAccessStatus_` | `access_requests.status`, `decided_by`, `decided_at` | isto |

### API

| Staro | Novo | Napomena |
|---|---|---|
| `api_init` | `GET /api/me` + `GET /api/state` | isto; broj zahteva na čekanju je `naCekanju` |
| `api_register` | `POST /api/access/register` (zahtev za pristup), `/api/access/update`, `/withdraw`, `/resubmit` | zamenjeno: korisnik ne bira sam opštinu bez odobrenja |
| `api_adminAccess` | `GET /api/access-admin/list` | isto + koordinatori u svojoj nadležnosti |
| `api_approve` | `POST /api/access-admin/approve` | isto + uloga i nadležnost; masovno: `/bulk-approve` |
| `api_reject` | `POST /api/access-admin/reject` | isto + razlog koji korisnik vidi |
| `api_addUser` | `POST /api/access-admin/add` (i masovno `/bulk-preview`, `/bulk-commit`) | isto + pozivni link za lozinku |
| `api_updateUser` | `POST /api/access-admin/update` | isto |
| `api_revoke` | `POST /api/access-admin/disable` (i `/enable` za vraćanje) | isto; nalog se ne briše |
| `api_createRequest` | `POST /api/requests/create` (sa `addTo` = "Dodaj mesta") | isto |
| `api_updateRequest` | `POST /api/requests/update` (`n` = deo otvorenih mesta) | isto |
| `api_cancelOpen` | `POST /api/requests/cancel-open` | isto (otkazuju se poslednja otvorena mesta) |
| `api_fill` | `POST /api/slots/fill` | isto; atomski, opština ne popunjava sopstveni zahtev (osim admina) |
| `api_updatePerson` | `POST /api/slots/update-person` | isto |
| `api_release` | `POST /api/slots/release` | isto |
| `api_setContact` | `POST /api/slots/contact` | isto |
| `setup` | migracije (`npm run db:remote`), `BOOTSTRAP_ADMINS`, `npm run pozivnica -- mejl --remote --admin` | zamenjeno |

## Index.html (pregledač)

### Stanje i pomoćne funkcije

| Staro | Novo | Napomena |
|---|---|---|
| `S` | `S` u `public/js/state.js` | isto |
| `PRI` | `PRI` (isti fajl) | isto |
| `esc` | `esc` (`public/js/ui.js`) | isto |
| `jsq` | | nije potrebno: nema inline JavaScript-a (CSP), akcije idu preko `data-act` |
| `call` | `get`/`post` (`public/js/api.js`) | zamenjeno (`fetch` umesto `google.script.run`) |
| `errMsg` | poruke sa servera (`{ error }`) u `api.js` | isto |
| `toast`, `busy` | `toast`, `busy` (`public/js/ui.js`) | isto |
| `myOp` | `S.actAs`, `myOpName` (`public/js/state.js`) | isto |
| `isAdmin`, `myRegion`, `canSwitch` | `S.me.uloga`, `S.me.nadleznost`, `S.me.radimKao` | isto |
| `opsOptions` | `opstinaPicker` (`public/js/ui.js`), "Radim kao" u `app.js` | isto + pretraga |
| `opts` | `opts` u pojedinačnim ekranima | isto |
| `regions`, `regionOf` | `S.me.opstine`, `regionOptions`, `inRegion` (`state.js`) | isto + "Moja nadležnost" |
| `plural` | `plural` (`ui.js`) | isto |
| `setRows` | `setRows` (`state.js`) + `jmbgCounts`/`problemsFor` (`shared/validators.js`) | isto |
| `groups` | `groups` (`state.js`) | isto |
| `statsByOp` | `statsByOp` (`state.js`) | isto |
| `pctBar` | `pctBar` (`state.js`) | isto |
| `pol`, `kontaktLabel` | `kontaktLabel` (`state.js`) | isto (Kontaktiran/Kontaktirana iz JMBG-a) |
| `probChips` | `probChips` (`state.js`) | isto |

### Mapa

| Staro | Novo | Napomena |
|---|---|---|
| `MAP` (učitavanje `MAPA`) | `load()` u `public/js/map.js`, geometrija u `public/data/mapa.json` | isto; kešira se |
| `SCALE_F`, `SCALE_D`, `colorFor` | isto ime, `public/js/map.js` | isto |
| `regionVB` | `regionVB` (`map.js`) | isto + "Moja nadležnost" |
| `mapBlock` | `mapBlock` (`map.js`) | isto |
| `drawMap` | `drawMap` (`map.js`) | isto + pinch na telefonu |
| `zoomAt`, `zoomMap` | unutar `drawMap` i akcija `map-zoom` | isto |
| `setRegion` | akcije `map-region` i `set-region` | isto |

### Pokretanje i ekrani bez pristupa

| Staro | Novo | Napomena |
|---|---|---|
| `boot`, `handleInit` | `start`, `render` (`public/js/app.js`) | isto |
| `refresh` | dugme Osveži → `refreshAll` | isto |
| `act` | `act` (`app.js`) | isto (vraća sveže redove) |
| `renderNoAccess` | ekrani "Zahtev je poslat", "Zahtev je odbijen", "Pristup ti je uklonjen" (`renderStatus` u `app.js`) i stranica za prijavu | zamenjeno |
| `renderFatal` | poruka "Greška" sa "Pokušaj ponovo" u `app.js` | isto |
| `renderRegister`, `doRegister` | forma "Zatraži pristup" (`public/prijava.html`, `public/js/prijava.js`) | zamenjeno |
| `render` | `render` + zaglavlje (`header`) u `app.js` | isto + meni naloga (promena lozinke, tema, odjava) |

### 1. Moji zahtevi

| Staro | Novo | Napomena |
|---|---|---|
| `viewZahtevi` | `render` u `public/js/views/zahtevi.js` | isto; svi zahtevi opštine, prikazan autor |
| `modalHead`, `openModal`, `closeModal`, `v` | `openModal`, `closeModal` (`ui.js`), `v` u ekranima | isto + Escape i klik van prozora |
| `mNewRequest`, `doNewRequest` | `newRequest` (`zahtevi.js`) | isto |
| `mEditRequest`, `doEditRequest` | `editRequest` (`zahtevi.js`) | isto ("Ceo zahtev" ili "Samo deo otvorenih mesta") |
| `mAddSlots` | `addSlots` (`zahtevi.js`) | isto |
| `mCancel` | `cancelSlots` (`zahtevi.js`) | isto |
| `setContact` | `contact` (`zahtevi.js`), štikla u prvoj koloni "Kontaktiran" | isto, čuva se odmah |
| `mComment` | `comment` (`zahtevi.js`) | isto |

### Izvoz

| Staro | Novo | Napomena |
|---|---|---|
| `EX_HEAD` | `EX_HEAD` (`public/js/export.js`) | isto, isti redosled kolona |
| `exRows`, `exData` | `exRows` (`export.js`) | isto |
| `EX`, `mExport`, `exRefresh` | `exportModal` (`export.js`) | isto ("Samo kompletni i ispravni", "JMBG i telefon kao tekst") |
| `exCopy` | akcija `ex-copy` → `copyText` | isto (TSV) |
| `exCsv` | `toCsv` + akcija `ex-csv` | isto (`;`, UTF-8 sa BOM-om, `="..."`) |
| (nije postojalo) | Podešavanja → **Pun izvoz baze (JSON)** | novo, za admina |

### 2. Kome trebaju ljudi, 3. Ljudi koje dajemo, osoba

| Staro | Novo | Napomena |
|---|---|---|
| `viewOtvoreni` | `render` u `public/js/views/otvoreni.js` | isto (mapa, filteri, sortiranje po prioritetu pa po broju slobodnih) |
| `viewLjudi` | `render` u `public/js/views/ljudi.js` | isto (problematični prvi) + izvoz |
| `mRelease` | `release` (`public/js/person.js`) | isto |
| `mPerson`, `doPerson` | `personModal` (`person.js`) | isto |
| `hintJmbg` | `hintJmbg` (`person.js`) | isto ("✓ Ispravan, rođen…", "Već uneto: …") |
| `hintTel` | `hintTel` (`person.js`) | isto |

### 4. Pregled i mapa

| Staro | Novo | Napomena |
|---|---|---|
| `viewPregled` | `render` u `public/js/views/pregled.js` | isto (5 brojeva, greške, tabela po opštinama, klik otvara spisak) |
| "Izvezi sve/region" (admin), "Izvezi region" (koordinator) | `export-all`, `export-scope` (`pregled.js`) | isto; koordinator izvozi svoju nadležnost |

### 5. Pristup

| Staro | Novo | Napomena |
|---|---|---|
| `normName`, `guessOp` | `normName`, `findMunicipality` (`public/shared/text.js`) | isto + predlog najsličnije opštine |
| `loadAccess`, `accAct` | `renderPristup`, `act` (`public/js/views/pristup.js`) | isto |
| `viewPristup` | `drawSections` (`pristup.js`): zahtevi na čekanju, zahtevi za novu lozinku, korisnici, dodavanje, ranije odluke | prošireno |
| `userFields` | `userModal`, `roleChoice`, stablo `ScopeTree` (`public/js/scope-tree.js`) | prošireno (stablo nadležnosti) |
| `mApprove` | `userModal('approve', …)` | isto + uloga i nadležnost |
| `mAddUser` | forma "Jedan po jedan" i "Masovno" | isto + masovno + pozivi |
| `mEditUser` | `userModal('edit', …)`, "Vrati pristup" → `/enable` | isto |
| `mRevoke` | `disableModal` | isto |

## Mapa.html i UPUTSTVO.md

| Staro | Novo | Napomena |
|---|---|---|
| `MAPA = {w, h, m, reg, kim}` | `public/data/mapa.json` (`scripts/extract-map.mjs`) | isto; KiM nije region |
| UPUTSTVO: tabela, skripta, objavljivanje | README, odeljci 1 do 5 | zamenjeno |
| UPUTSTVO: dodavanje ljudi, "Request access", forma | README, odeljak 6 i 7 | zamenjeno |
| UPUTSTVO: admin, regionalni koordinator | README, odeljak 6 (uloge) | prošireno |
| UPUTSTVO: provere pri unosu | `public/shared/validators.js`, `src/lib/person.ts` | isto |
| UPUTSTVO: izmene koda kasnije | README, odeljak 5 (push na `main`) | zamenjeno |
| UPUTSTVO: "Ako nešto ne radi" | README, odeljak 11 | zamenjeno |
| Ručna izmena same Google tabele | nema; umesto toga izvoz (TSV/CSV), pun izvoz baze i Podešavanja | svesno izbačeno (bezbednost) |

## Šta je svesno drugačije

- **Prijava:** mejl i lozinka umesto Google naloga i deljenja tabele; zahtev za pristup u aplikaciji umesto Google "Request access" ili forme.
- **Bez ručnog menjanja podataka u tabeli:** sve izmene idu kroz aplikaciju, sa proverama i dnevnikom.
- **Uvoz iz stare tabele (faza 7):** nije napravljen, jer nije bio potreban.
- **Novo u odnosu na staru aplikaciju:** koordinator sa proizvoljnom nadležnošću (regioni i opštine), masovno dodavanje i odobravanje, odbijanje sa razlogom, zahtevi za novu lozinku, promena lozinke, Podešavanja (opštine i regioni), dnevnik izmena u aplikaciji, pun izvoz baze, prikaz prilagođen telefonu.

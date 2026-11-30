# Uvoz kontrolora: prelazak sa Apps Script-a na Cloudflare

Praviš novu web aplikaciju "Uvoz kontrolora" na Cloudflare-u. Ona zamenjuje postojeću Google Apps Script aplikaciju koja već radi. **Ništa od postojeće funkcionalnosti ne sme da se izgubi.** Postojeći kod je u folderu `reference/apps-script/` (`Code.gs`, `Index.html`, `Mapa.html`, `appsscript.json`, `UPUTSTVO.md`). On je izvor istine za ponašanje, tekstove, provere i dizajn. Pre bilo kakvog koda pročitaj ga ceo.

Najvažniji deo ovog posla je **sistem naloga**: kako neko traži pristup, kako ga admin odobrava, kako admin sam dodaje ljude i kako se dodeljuju uloge. Taj deo mora biti urađen temeljno, bezbedno i jednostavno za korisnike.

---

## 0. Kako da radiš

1. Pročitaj sve u `reference/apps-script/` i ovaj dokument do kraja.
2. Pre kodiranja napiši mi kratak plan: struktura projekta, šema baze, spisak API ruta, faze. Navedi sve što ti je nejasno ili kontradiktorno i **pitaj me pre nego što kreneš**.
3. Radi u fazama iz odeljka 12. Posle svake faze pokreni testove i ukratko mi javi šta je gotovo.
4. Svi tekstovi u interfejsu su na srpskom, latinicom. **Nigde ne koristi em crticu (dugu crtu, znak U+2014)**, ni u interfejsu ni u dokumentaciji. Umesto nje koristi zarez, dvotačku, zagradu ili tačku.
5. Ne dodaji biblioteke bez potrebe. Svaku zavisnost obrazloži.

---

## 1. Kontekst

- Studentska posmatračka mreža. Opštine šalju kontrolore (ČBO, Uzorak) u druge opštine kojima fale ljudi.
- Opština kojoj trebaju ljudi pravi **zahtev**: koliko ljudi, koja funkcija, prioritet, mogućnost glasanja. Druge opštine **popunjavaju mesta** konkretnim ljudima. Ko prvi upiše, njegovo je mesto.
- Korisnika je oko 20 do 50. Svi koriste lične Gmail ili druge mejl naloge, nema zajedničkog domena.
- Podaci sadrže **JMBG, telefone, adrese i mejlove**. To su osetljivi lični podaci i bezbednost je prioritet.
- Svi korisnici sa pristupom smeju da vide sve zahteve i sve ljude (ovo je svesna odluka, međusobno se veruju). Ograničenja su na tome **ko šta sme da menja**.

---

## 2. Tehnologija

- **Cloudflare Workers sa statičkim fajlovima** (jedan Worker služi i frontend i API). Ako imaš jak razlog za Pages + Functions, obrazloži.
- **D1** (SQLite) kao baza. Migracije u `migrations/`, verzionisane.
- **Prijava: isti način kao u mom postojećem projektu sa mapom trenera** (vidi 3.0). Aplikacija **nikad ne čuva lozinke**.
- Backend u **TypeScript-u**. Lagan ruter (npr. Hono) je u redu.
- Frontend: kreni od postojećeg `Index.html` (vanilla JS, bez frameworka). Prenesi ga u statičke fajlove i zameni `google.script.run` pozivima `fetch` na API. Ako misliš da je framework bolji, pitaj me pre toga.
- `wrangler` za razvoj i deploy. Konfiguracija u `wrangler.toml` (ili `.jsonc`), tajne preko `wrangler secret`.
- Besplatni limiti Cloudflare-a moraju biti dovoljni.

---

## 3. Prijava i nalozi (NAJVAŽNIJI DEO)

### 3.0 Način prijave: preuzmi iz projekta sa mapom trenera (PITAJ ME PRE IMPLEMENTACIJE)

- Imam postojeći projekat, sajt sa **mapom trenera**, koji već ima prijavu koja mi odgovara. Login u ovoj aplikaciji mora da radi **isto kao tamo**.
- Pre faze 2: pitaj me gde je taj projekat (putanja na disku ili repo), pronađi u njemu kako je urađena prijava i napiši mi kratak opis: koji servis ili biblioteka, kako se korisnik prijavljuje, kako server proverava identitet, gde se čuvaju sesije, koje tajne i podešavanja su potrebni.
- Predloži kako da isti mehanizam preneseš ovde i šta treba dodati da bi radio tok zahteva i odobravanja iz 3.3 do 3.7. **Čekaj moju potvrdu pre implementacije.**
- **Ne koristi prijavu jednokratnim kodom na mejl** (One-time PIN, magic link i slično). To ne želim.
- Ako je u tom projektu nešto nebezbedno (npr. identitet se proverava samo u pregledaču, sesija bez potpisa, tajna u kodu), reci mi i predloži ispravku, ali zadrži isti doživljaj za korisnika.

### 3.1 Princip

- **Prijava** (ko si): mehanizam iz 3.0. Rezultat prijave je **potvrđen mejl** korisnika, koji server zna pouzdano.
- **Ovlašćenje** (šta smeš): aplikacija, preko tabele `users` u D1.
- Prijaviti se može **svako** ko ima nalog kod izabranog načina prijave (npr. svako sa Google nalogom). Tako i neko ko još nema pristup može da se prijavi i **pošalje zahtev za pristup**. Sve ostalo blokira aplikacija na serveru, na osnovu `users` tabele. Ne oslanjaj se na spoljni spisak dozvoljenih mejlova (npr. u Cloudflare Access politici), jer onda tok zahteva ne bi radio.
- "Napraviti nalog" znači upisati mejl u `users` sa statusom `active`. Lozinke ne postoje.

### 3.2 Provera identiteta na serveru

- Na **svakom** API zahtevu server proverava identitet kriptografski (potpisan token ili potpisana sesija, provera potpisa, izdavaoca, publike i isteka), na način koji odgovara mehanizmu iz 3.0. Mejl se normalizuje u mala slova.
- **Nikad** se ne veruje mejlu, ulozi ili opštini koje šalje frontend, niti nepotpisanim zaglavljima i kolačićima.
- Za lokalni razvoj postoji `DEV_AUTH_EMAIL`, koji radi **samo** kad je `ENVIRONMENT=development`. Ako je ta promenljiva postavljena u produkciji, server mora da odbije da radi (fail closed) i to upiše u log. Napiši test za ovo.
- Dugme **Odjava** briše sesiju (i odjavljuje sa spoljnog servisa ako mehanizam to traži).

### 3.3 Statusi korisnika

| Status | Značenje | Šta korisnik vidi |
|---|---|---|
| (nema zapisa) | Prijavio se, nikad nije tražio pristup | Ekran "Zatraži pristup" sa formom |
| `pending` | Poslao zahtev, čeka | "Zahtev je poslat", detalji zahteva, dugmad **Izmeni zahtev** i **Povuci zahtev** |
| `active` | Ima pristup | Aplikacija |
| `rejected` | Zahtev odbijen | "Zahtev je odbijen", razlog ako ga je admin upisao, dugme **Pošalji novi zahtev** |
| `disabled` | Pristup uklonjen | "Pristup ti je uklonjen", dugme **Zatraži ponovo** |

Dozvoljeni prelazi i ko ih radi:

| Prelaz | Ko |
|---|---|
| (nema) → `pending` | korisnik sam |
| `pending` → (nema) | korisnik (povuče zahtev) |
| `pending` → `active` | admin, ili koordinator kome je opština iz zahteva u nadležnosti (vidi 3.6) |
| `pending` → `rejected` | admin, ili koordinator kome je opština iz zahteva u nadležnosti (vidi 3.6) |
| `rejected` / `disabled` → `pending` | korisnik (novi zahtev) |
| (nema) / bilo koji → `active` | admin (direktno dodavanje ili vraćanje pristupa) |
| `active` → `disabled` | admin, ili koordinator za korisnike čija je opština u njegovoj nadležnosti |

Svaki prelaz se upisuje u `audit_log`: ko, kome, šta, kada, stara i nova vrednost.

### 3.4 Zahtev za pristup (korisnik)

- Kad se neko prijavi, a nema aktivan nalog, vidi ekran **Zatraži pristup**:
  - Mejl je prikazan i **ne može da se menja** (dolazi iz potvrđene prijave).
  - Polja: **Ime i prezime** (obavezno), **Opština** (obavezno, padajući meni grupisan po regionima, sa pretragom), **Telefon** (nije obavezno, ista provera kao za kontrolore), **Napomena** (nije obavezno, npr. "koordinator za BM u Bloku 45" ili "uputio me X").
  - Dugme **Pošalji zahtev**.
- Posle slanja korisnik vidi status `pending` sa svojim podacima. Može da izmeni ili povuče zahtev.
- Ograničenje zloupotrebe: najviše 3 zahteva po mejlu dnevno (izmene se ne broje). Dužine polja su ograničene na serveru.
- Ako je korisnik ranije bio `rejected` ili `disabled`, admin to vidi uz novi zahtev (oznaka "ranije odbijen" ili "ranije uklonjen", sa datumom).
- **Obaveštenje adminima**: kad stigne novi zahtev, svi admini (i koordinatori kojima je ta opština u nadležnosti, ako važi 3.6) dobijaju mejl preko Cloudflare Email Routing `send_email` bindinga, ako je podešen. Ako nije, aplikacija radi i bez toga, a broj zahteva na čekanju se vidi na kartici **Pristup**. Mejl sadrži ime, mejl, opštinu, napomenu i link na karticu Pristup. Nikakve druge lične podatke.

### 3.5 Admin: kartica Pristup

Vide je samo admini (i koordinatori u ograničenom obimu, vidi 3.6). Ima tri dela:

**A) Zahtevi na čekanju** (broj na kartici u navigaciji)
- Tabela: vreme, mejl, ime, opština koju je upisao, telefon, napomena, oznake ("ranije odbijen" itd.).
- **Odobri** otvara prozor sa poljima: ime (popunjeno), opština (popunjena iz zahteva, može da se promeni), **uloga** (korisnik / koordinator / admin), **nadležnost** (samo za koordinatora, birač iz 3.7). Potvrda postavlja status `active`.
- **Odbij** otvara prozor sa razlogom (nije obavezno, korisnik ga vidi).
- Masovno: štiklirati više zahteva i odobriti ih sa opštinama iz zahteva.

**B) Korisnici**
- Tabela: mejl, ime, opština, uloga, nadležnost (kratko: "Istok, Zapad + 3 opštine", ceo spisak u tooltipu), status, poslednja prijava, ko ga je dodao ili odobrio i kada.
- Filteri: status, uloga, region, pretraga po imenu ili mejlu.
- Akcije: **Izmeni** (ime, opština, uloga, nadležnost), **Ukloni pristup** (`disabled`, uz potvrdu), **Vrati pristup**.
- Brisanje naloga ne postoji, samo `disabled`, da ostane trag ko je šta uneo.

**C) Dodaj korisnike**
- **Jedan po jedan**: mejl, ime, opština, uloga, nadležnost (za koordinatora). Status odmah `active`. Kad se ta osoba prvi put prijavi, odmah ulazi u aplikaciju, bez zahteva i bez dodatne registracije.
- **Masovno**: polje u koje se nalepi spisak, red po red, u obliku `mejl; ime; opština` ili `mejl, ime, opština` (prepoznati oba). Pre upisa prikaži pregled: ispravni redovi, nepoznate opštine (sa predlogom najsličnije), duplikati, već postojeći korisnici. Upis tek posle potvrde.
- Posle dodavanja ponudi **tekst poziva za kopiranje**: "Dobio si pristup aplikaciji Uvoz kontrolora. Otvori <link> i prijavi se sa <mejl>." Ako je mejl podešen, ponudi i slanje poziva mejlom.

**Pravila zaštite**
- Uvek mora postojati bar jedan aktivan admin. Admin ne može sebi da skine admin ulogu ni da ukloni sebi pristup.
- Mejlovi iz tajne `BOOTSTRAP_ADMINS` (lista razdvojena zarezima) su uvek aktivni admini, i pri prvom pokretanju se automatski upisuju. Tako se ne može desiti da niko nema pristup.
- Uloge proverava **server** na svakoj ruti. Frontend samo sakriva dugmad.

### 3.6 Uloge i ovlašćenja

| Uloga | Šta sme |
|---|---|
| **Korisnik** (opština) | Radi u ime svoje opštine: pravi i menja zahteve svoje opštine, popunjava tuđe zahteve, menja i povlači ljude koje je dala njegova opština, štiklira kontakte i piše komentare za zahteve svoje opštine, izvozi podatke za svoje zahteve. Vidi sve. |
| **Koordinator** (nadležnost N) | Sve što i korisnik, ali preko **"Radim kao"** bira bilo koju opštinu iz svoje nadležnosti N (i svoju opštinu, ako nije u N). Nadležnost je **proizvoljan skup celih regiona i pojedinačnih opština** (vidi 3.7). U Pristupu: vidi i odobrava ili odbija zahteve čija je opština u N, dodaje korisnike sa ulogom **korisnik** za opštine iz N, uklanja pristup korisnicima čija je opština u N. **Ne može** da dodeli ulogu koordinatora ni admina, niti da menja nečiju nadležnost. Izvoz za sve opštine iz N. |
| **Admin** | Sve. "Radim kao" bilo koja opština. Puna kartica Pristup. Podešavanja. Izvoz svega. |

- Opština za "Radim kao" se šalje uz svaki zahtev, ali server **uvek** proverava da li korisnik sme da radi u ime te opštine.
- Mogućnost da koordinatori odobravaju zahteve stavi kao podešavanje (`COORDINATOR_CAN_APPROVE`, podrazumevano uključeno), da mogu da je isključim.

### 3.7 Nadležnost koordinatora (birač sa štiklama)

- Nadležnost se dodeljuje **stablom sa štiklama**: region kao roditelj, njegove opštine ispod (region se može otvoriti i zatvoriti). Iznad stabla je pretraga opština.
- **Štikla na regionu** = ceo region. To se čuva kao **region**, ne kao spisak opština, pa ako se regionu kasnije doda opština, koordinator je automatski dobija.
- **Štikle na pojedinačnim opštinama** = samo te opštine. Mogu biti iz različitih regiona.
- Kombinacije su dozvoljene: npr. ceo region Istok, ceo region Zapad, plus Zemun i Pančevo.
- Ako je region štikliran, njegove opštine su prikazane kao štiklirane i zaključane (pokriva ih region). Ako je štiklirano samo nekoliko opština regiona, štikla regiona je u stanju "delimično" (indeterminate). Ako ručno štikliraš sve opštine regiona, ponudi da se to sačuva kao ceo region.
- Ispod stabla je pregled: "Nadležnost: Istok (22 opštine), Zapad (31), Zemun, Pančevo · ukupno 55 opština".
- Koordinator mora imati bar jednu stavku u nadležnosti. Server odbija praznu nadležnost.
- Efektivna nadležnost = sve opštine izabranih regiona ∪ izabrane pojedinačne opštine. Računa je **server**, na jednom mestu (jedna funkcija), i koristi je za "Radim kao", za odobravanje u Pristupu, za izvoz, i za podrazumevani prikaz mape i pregleda (zumirano na oblast nadležnosti).
- U zaglavlju koordinator ima oznaku **KOORDINATOR** sa kratkim opisom nadležnosti, a "Radim kao" lista samo njegove opštine, grupisane po regionima.
- Promena nadležnosti važi odmah (sledeći API poziv) i upisuje se u `audit_log` sa starom i novom vrednošću.

---

## 4. Domen: zahtevi i mesta

Zadrži model iz `Code.gs`: **zahtev (grupa)** ima N **mesta**, a svako mesto je jedan kontrolor.

### 4.1 Zahtev
- Polja: opština (koja traži), region (izveden iz opštine), funkcija, prioritet, mogućnost glasanja, napomena, ko je i kada napravio.
- **Funkcija**: `ČBO`, `Uzorak`
- **Prioritet**: `Visok`, `Srednji`, `Nizak` (tim redom i za sortiranje)
- **Mogućnost glasanja** (obavezno, bez opcije "nije bitno"): `Žrtvuju glasove`, `Glasaju pa putuju`, `Prebacuju glasanje`
- Liste neka budu u jednom konfiguracionom fajlu, da se lako menjaju.
- Jedna opština može imati **više zahteva** sa različitim podešavanjima (npr. 10 Visok, 15 Srednji, 5 Nizak).

### 4.2 Akcije nad zahtevom (opština koja traži, njen koordinator, admin)
- **Novi zahtev**: funkcija, broj mesta (1 do 200), prioritet, glasanje, napomena.
- **Izmeni**: menja funkciju, prioritet, glasanje i napomenu.
  - "Ceo zahtev": važi za sva mesta, i popunjena.
  - "Samo deo otvorenih mesta: N od M": N otvorenih mesta se odvaja u **novi zahtev** sa novim podešavanjima. Popunjena mesta ostaju u starom.
- **Dodaj mesta**: dodaje N otvorenih mesta u isti zahtev.
- **Smanji broj**: otkazuje N **otvorenih** mesta (status `Otkazan`, ne briše se). Popunjena se ne diraju.

### 4.3 Mesto
- Status: `Otvoren`, `Popunjen`, `Otkazan`.
- Kad je popunjeno: opština koja daje, ko je upisao i kada, i podaci o osobi:
  - **Ime*** i **Prezime*** (obavezno)
  - **JMBG** (nije obavezno pri unosu, ali bez njega unos nije kompletan)
  - **Telefon**, **Mejl**, **Mesto prebivališta**, **Adresa prebivališta**
  - **Nivo obuke**: `Online`, `Online i Malverzacije`, `Malverzacije`
  - **Lični smeštaj**: Da / Ne / nije uneto
  - **Lični prevoz**: Da / Ne / nije uneto
- Polja koja **opština koja traži** popunjava za svako mesto: **Kontaktiran** (da/ne) i **Komentar ciljane opštine**.
- **Nema** broja lične karte i **nema** rednog broja (svesno izbačeno).
- Svako mesto pamti ko ga je poslednji menjao i kada.

### 4.4 Akcije nad mestom
- **Dodaj osobu** (opština koja daje): bira se zahtev, a server **atomski** uzima prvo slobodno mesto (jedan SQL `UPDATE ... WHERE id = (SELECT ... status='Otvoren' ... LIMIT 1) ... RETURNING`, ili D1 batch). Dva istovremena upisa ne smeju zauzeti isto mesto. Napiši test.
  - Opština ne može da popuni sopstveni zahtev (osim admina).
  - Ako je u međuvremenu sve popunjeno, jasna poruka.
- **Izmeni osobu**: opština koja je dala osobu (ili njen koordinator, ili admin).
- **Povuci osobu**: briše podatke o osobi, mesto ponovo postaje `Otvoren`, resetuje kontakt i komentar.
- **Kontaktiran** i **komentar**: opština koja traži (ili njen koordinator, ili admin).

### 4.5 Provere (identično kao u `Code.gs`, na serveru i u pregledaču, isti kod)
- **JMBG**: tačno 13 cifara (razmaci, tačke i crtice se uklanjaju); prvih 7 cifara je ispravan datum (`DDMMGGG`, GGG ≥ 800 znači 1GGG, inače 2GGG); kontrolna cifra po mod 11 (težine 7,6,5,4,3,2 na parove cifara, `m = 11 - (zbir % 11)`, ako je m > 9 onda 0); datum nije u budućnosti; osoba ima bar 18 godina; najviše 100 godina. Poruke grešaka preuzmi iz `checkJmbg`.
- **Duplikat JMBG**: isti JMBG ne sme biti na dva mesta koja nisu otkazana. Server odbija, a poruka kaže kome je već dodeljen.
- **Telefon**: normalizacija na `+381...` (`06x` → `+3816x`, `00381` → `+381`); format koji nije srpski mobilni ili fiksni, niti strani, dobija upozorenje (ne blokira).
- **Mejl**: osnovna provera oblika.
- Uživo u formi: ispod JMBG-a piše "✓ Ispravan, rođen DD.MM.GGGG. (X god.)", greška ili "Već uneto: ime prezime (ide u opštinu)". Ispod telefona normalizovan broj ili upozorenje.
- **Oznake problema** po osobi: `Nema JMBG`, `Neispravan JMBG`, `Duplikat JMBG`, `Nema telefon`, `Proveri telefon`. **Kompletan** unos = popunjeno mesto bez ijednog problema.
- Server proverava sve dužine i dozvoljene vrednosti iz lista.

---

## 5. Ekrani (prenesi iz `Index.html`, sa istim ponašanjem)

Zaglavlje: tamnoplavo, logo, mejl korisnika, **Radim kao** (admin: sve opštine po regionima; koordinator: opštine iz njegove nadležnosti) sa oznakom uloge (ADMIN crveno, KOORDINATOR plavo, uz kratak opis nadležnosti), **Osveži**, **Odjava**. Kartice ispod zaglavlja sa brojevima.

1. **Moji zahtevi** (broj = mesta koja fale)
   - Četiri kartice sa brojevima: traženo ukupno, još fali, kompletno i ispravno, čeka da ih kontaktirate.
   - Dugmad **Izvezi sve dobijene** i **+ Novi zahtev**.
   - Kartica po zahtevu, sortirano po prioritetu: oznake (funkcija, prioritet, glasanje), "Popunjeno X/Y · kompletno · kontaktirano", traka napretka (zeleno kompletno, svetloplavo popunjeno), dugmad **Izmeni**, **Dodaj mesta**, **Smanji broj**, **Izvezi**, napomena.
   - Tabela popunjenih mesta. **Prva kolona se zove "Kontaktiran" i u njoj je samo štikla, bez teksta**. Klik odmah čuva. Zatim: ime i prezime, provera (oznake), JMBG, telefon, mejl, mesto, obuka, lični smeštaj, lični prevoz, opština koja daje, komentar (sa "dodaj" ili "izmeni").
   - Ispod: "Još N mesta čeka da ih neka opština popuni."
2. **Kome trebaju ljudi** (broj = slobodna mesta kod drugih opština)
   - Levo **mapa**, desno lista. Filteri: region (sinhronizovan sa mapom), funkcija, prioritet, pretraga. Oznaka izabrane opštine sa "×".
   - Tabela: opština (sa regionom i glasanjem ispod), funkcija, prioritet, napomena, "fali X / Y", dugme **Dodaj osobu**. Sortirano po prioritetu, pa po broju slobodnih.
   - Klik na opštinu na mapi filtrira listu na tu opštinu.
3. **Ljudi koje dajemo**
   - Kartice sa brojevima: ukupno, u redu, treba dopuniti.
   - Tabela, problematični prvi: ime, JMBG, telefon, funkcija, obuka, provera, gde ide (sivo), **Izmeni**, **Povuci**.
4. **Pregled i mapa**
   - Pet kartica: traženo, popunjeno, još fali, kompletno, kontaktirano (za izabrani region ili sve).
   - Mapa levo. Desno: **Greške koje treba ispraviti** (osoba, problem, opština koja ispravlja, gde ide), zatim tabela po opštinama (traženo, popunjeno, fali, kompletno, napredak), sortirana po tome koliko fali. Klik na red ili na opštinu na mapi otvara spisak dodeljenih ljudi.
   - Izvoz: admin sve ili region, koordinator svoja nadležnost.
5. **Pristup** (vidi 3.5)
6. **Podešavanja** (samo admin): spisak opština i regiona (dodaj, preimenuj, premesti u drugi region, deaktiviraj, uz upozorenje ako opština ima podatke). Ne mora biti lepo, mora biti bezbedno.
7. Ekrani za prijavljene bez naloga: **Zatraži pristup**, **Zahtev na čekanju**, **Odbijen**, **Uklonjen** (vidi 3.3).

### 5.1 Izvoz
- Prozor sa pregledom teksta, dugmad **Kopiraj** (TSV za Sheets/Excel) i **Preuzmi CSV** (`;`, UTF-8 sa BOM-om).
- Opcije: **Samo kompletni i ispravni**, **JMBG i telefon kao tekst** (TSV: prefiks `'`; CSV: `="..."`), uključeno podrazumevano.
- Kolone, ovim redom: Region, Opština, Prioritet, Mogućnost glasanja, Funkcija, Ime, Prezime, JMBG, Mesto prebivališta, Adresa prebivališta, Broj telefona, Imejl adresa, Nivo obuke, Lični smeštaj, Lični prevoz, Kontaktiran, Komentar ciljane opštine, Opština koja daje, Provera.
- Gde postoji: po zahtevu, "sve dobijene" za opštinu, nadležnost (koordinator), sve (admin).
- Admin dodatno ima **pun izvoz baze** (JSON) kao rezervnu kopiju.

### 5.2 Mapa (prenesi iz `Index.html` i `Mapa.html`)
- Geometrija opština je u `Mapa.html` (`const MAPA = {w, h, m:[{n, r, d, x, y}], reg:{region: path}, kim: path}`). Prebaci je u statički JSON fajl koji se učitava jednom i kešira.
- Dva režima: **Gde fali** (crvena skala 1–4, 5–9, 10–19, 20–39, 40+; zeleno "sve popunjeno"; sivo "nema") i **Ko daje** (plava skala po broju datih ljudi).
- Kružići sa brojem u centru opštine. Veličina je fiksna **u pikselima ekrana** pri svakom zumu.
- Podebljane granice šest regiona. **Kosovo i Metohija**: opštine iscrtane istom osnovnom bojom kao ostale i uokvirene granicom kao region, ali **nije region**: nema dugme, ne može da se klikne, ne ulazi u spisak opština.
- Dugmad regiona (Cela Srbija, Beograd, Novi Sad, Zapad, Kragujevac, Istok, Niš) zumiraju i filtriraju. Točkić miša zumira oko kursora, prevlačenje pomera, + i − dugmad. Na telefonu: pinch i prevlačenje.
- Tooltip: opština, region, traženo/popunjeno/fali, koliko visokog prioriteta, koliko je ljudi dala.
- Legenda ispod.

### 5.3 Dizajn

**Slobodno ulepšaj dizajn.** Postojeći `Index.html` je polazna tačka za raspored i ponašanje, ne konačan izgled. Cilj je aplikacija koja izgleda kao pravi, uredan proizvod, a ne kao interni alat.

Šta mora da ostane:
- Prepoznatljiv identitet: tamnoplava (`#14213d`, `#1d3557`) kao osnovna boja i crvena (`#c1121f`) za akcente, hitno i "fali". Nijanse, sivi tonovi i dodatne boje za status (zelena, narandžasta, plava) su tvoj izbor.
- Pregledno na prvi pogled: šta fali, šta je hitno, šta ima grešku. Boje i oznake moraju imati isto značenje svuda.
- Sve funkcije i informacije sa ekrana iz odeljka 5, uključujući štiklu "Kontaktiran" kao prvu kolonu bez teksta.
- Potpuno upotrebljivo na telefonu (jedna kolona, tabele se skroluju horizontalno ili prelaze u kartice).
- Tekstovi na srpskom, latinicom, bez em crtice.

Šta možeš da menjaš i unapređuješ:
- Tipografija, razmaci, hijerarhija, ikonice (lagan SVG set, bez teškog fonta sa ikonicama), prazna stanja, stanja učitavanja (skeleton), animacije prelaza (diskretne, poštuj `prefers-reduced-motion`).
- Raspored ekrana, navigacija, izgled tabela, modalnih prozora, formi i stabla sa štiklama.
- Ekrani za prijavu i zahtev za pristup neka budu posebno lepi i jasni, jer su prvo što nov korisnik vidi.
- Tamni režim je dobrodošao ako ne komplikuje održavanje.

Pristupačnost: dovoljan kontrast (WCAG AA), vidljiv fokus, rad tastaturom, `label` za svako polje, opisi za ikonice bez teksta.

Pre nego što kreneš sa frontendom (faza 5), pokaži mi predlog izgleda: jedan ili dva ključna ekrana (npr. "Moji zahtevi" i "Zatraži pristup") kao statičku stranicu, pa nastavi kad potvrdim.
---

## 6. Baza (predlog, slobodno poboljšaj i obrazloži)

- `regions(id, name, sort)`
- `municipalities(id, name UNIQUE, region_id, active)`
- `users(email PK, name, phone, municipality_id, role CHECK IN ('user','coordinator','admin'), status CHECK IN ('pending','active','rejected','disabled'), request_note, reject_reason, requested_at, decided_by, decided_at, created_by, created_at, last_login_at)`
- `user_scopes(email, region_id NULL, municipality_id NULL)`: nadležnost koordinatora, tačno jedno od dva polja je popunjeno (CHECK), jedinstveno po (email, region_id, municipality_id).
- `access_requests(id, email, name, phone, municipality_text, municipality_id, note, created_at, status, decided_by, decided_at, reason)`: istorija svih zahteva, da se vidi "ranije odbijen".
- `requests(id, municipality_id, function, priority, voting, note, created_by, created_at, updated_by, updated_at)`
- `slots(id, request_id, status, giver_municipality_id, filled_by, filled_at, first_name, last_name, jmbg, residence_place, residence_address, phone, email, training, own_accommodation, own_transport, contacted, comment, updated_by, updated_at)`
  - Delimični jedinstveni indeks: `UNIQUE(jmbg) WHERE jmbg IS NOT NULL AND status != 'Otkazan'`.
- `audit_log(id, at, actor_email, acting_as_municipality, action, entity, entity_id, details_json)`: svaka izmena podataka i naloga.
- Seed: regioni i opštine iz `OPSTINE_DEFAULT` u `Code.gs` (šest regiona, bez Kosova).

---

## 7. API

- REST ili RPC, po tvom izboru, ali dosledno. Svaka ruta: provera identiteta → učitavanje korisnika → provera statusa i uloge → provera "radim kao" → validacija ulaza → upis u transakciji ili batch-u → upis u `audit_log`.
- Greške vraćaju jasne poruke na srpskom, koje frontend prikazuje.
- Posle izmene vraćaj sveže stanje (kao sada `rows`) ili koristi jednostavno osvežavanje. Za 50 korisnika i nekoliko hiljada mesta učitavanje svega odjednom je u redu.
- Zaštita od CSRF: proveri `Origin` na zahtevima koji menjaju podatke, a kolačić sesije neka bude `HttpOnly`, `Secure`, `SameSite`.

---

## 8. Bezbednost (obavezno)

- Provera identiteta na **svakoj** API ruti. Javni su samo stranica za prijavu i statički fajlovi bez podataka.
- Nikakvi lični podaci u URL-ovima, query string-ovima ni u logovima (`console.log` ne sme da ispisuje JMBG, telefon, adresu).
- Zaglavlja: `Content-Security-Policy` (bez inline skripti ako je izvodljivo, inače nonce), `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Strict-Transport-Security`.
- Sav tekst koji dolazi od korisnika se escape-uje pri prikazu (postojeći `esc()`).
- Ograničenje broja zahteva po korisniku (npr. Workers Rate Limiting binding ili brojač u D1) za rute koje pišu, posebno za zahtev za pristup.
- Tajne (ključevi za prijavu i sesije, `BOOTSTRAP_ADMINS`) idu preko `wrangler secret` ili kao env promenljive, nikad u repo.
- Rezervne kopije: D1 Time Travel, plus admin izvoz celog stanja. U README opiši kako se vraća baza na raniji trenutak.

---

## 9. Prenos postojećih podataka

- Skripta ili admin ekran **Uvoz iz Google tabele**: prima CSV izvoz listova `Zahtevi` i `Korisnici` iz postojeće Apps Script tabele (kolone su definisane u `FIELDS` u `Code.gs`).
- Mapiranje: `grupa` → zahtev, svaki red → mesto, `Kontaktiran` Da/Ne → boolean, stari prioriteti (ako se pojave `Visoka/Srednja/Niska`) → `Visok/Srednji/Nizak`, opštine po imenu (nepoznate prijavi pre upisa).
- `Korisnici`: Admin=Da → admin, kolona "Koordinator regiona" → coordinator sa nadležnošću = taj ceo region, ostali → user. Svi `active`.
- Pre upisa: pregled (koliko zahteva, mesta, ljudi, korisnika; upozorenja), upis tek posle potvrde. Uvoz mora moći da se ponovi bez pravljenja duplikata (ključ: stari `ID` mesta).

---

## 10. Testovi

- Jedinični: `checkJmbg` (ispravni, pogrešna kontrolna cifra, nemoguć datum, maloletan, budućnost, sa razmacima i crticama), `normPhone`/`phoneOk`, mapiranje uvoza.
- Ovlašćenja (najvažnije), za svaku ulogu i status:
  - korisnik bez naloga i `pending` ne mogu ništa osim svog zahteva;
  - `disabled` je odmah blokiran;
  - korisnik ne može da radi kao druga opština;
  - koordinator može samo u opštinama iz svoje nadležnosti (testiraj kombinaciju: ceo region + pojedinačne opštine iz drugog regiona), i ne može da dodeli admina, koordinatora ni da menja nadležnost;
  - opština dodata u region posle dodele automatski ulazi u nadležnost koordinatora tog regiona;
  - prazna nadležnost se odbija;
  - admin ne može da ukloni sam sebe niti poslednjeg admina;
  - `DEV_AUTH_EMAIL` ne radi u produkciji.
- Konkurentnost: dva istovremena "Dodaj osobu" na zahtev sa jednim slobodnim mestom, uspeva tačno jedan.
- E2E (Playwright, sa lažnom prijavom u dev režimu): ceo tok **prijava bez naloga → zahtev → admin odobri sa opštinom i ulogom → korisnik ulazi**; admin dodeli koordinatora sa nadležnošću preko stabla sa štiklama (ceo region + nekoliko opština) → koordinator vidi tačno te opštine u "Radim kao"; admin direktno doda korisnika → korisnik ulazi bez zahteva; masovno dodavanje; odbijanje sa razlogom → novi zahtev; uklanjanje pristupa; novi zahtev za mesta → druga opština popuni → štikla kontaktiran → izvoz.
- `seed:demo` komanda koja puni bazu primerima (kao demo u `reference/`) za lokalni razvoj.

---

## 11. Dokumentacija (README.md, na srpskom, korak po korak za nekoga ko nije radio sa Cloudflare-om)

1. Šta treba unapred (Cloudflare nalog, opciono domen, Node, wrangler).
2. Pravljenje D1 baze, pokretanje migracija i seed-a.
3. **Podešavanje prijave klik po klik**, za mehanizam iz 3.0 (npr. pravljenje OAuth klijenta, dozvoljene adrese za povratak, gde se nalaze ključevi), tako da mogu sam da ponovim na novom domenu.
4. Tajne i promenljive.
5. Deploy.
6. Prvi ulazak (bootstrap admin), dodavanje prvih korisnika (pojedinačno i masovno), slanje linka ljudima.
7. Kako izgleda tok zahteva za pristup iz ugla korisnika (za slanje ljudima, kratko).
8. Uvoz podataka iz stare Google tabele.
9. Rezervne kopije i vraćanje baze.
10. Opciono: mejl obaveštenja preko Email Routing-a.
11. Česti problemi.

---

## 12. Faze

1. Plan i pitanja (čekaš moj odgovor).
2. Analiza prijave iz projekta sa mapom trenera i predlog (vidi 3.0), čekaš moju potvrdu. Zatim kostur projekta, wrangler, D1 šema i migracije, seed opština, prijava i provera identiteta, dev režim, testovi za auth.
3. **Nalozi**: statusi, zahtev za pristup, kartica Pristup (zahtevi, korisnici, dodavanje pojedinačno i masovno), uloge, nadležnost koordinatora sa stablom štikli, audit log, testovi ovlašćenja. Ovde stani i pokaži mi pre nego što nastaviš.
4. Zahtevi i mesta: sve akcije iz odeljka 4, provere, atomsko popunjavanje, testovi.
5. Frontend: predlog izgleda za potvrdu (vidi 5.3), pa svi ekrani iz `Index.html` u novom dizajnu, izvoz.
6. Mapa.
7. Uvoz iz Google tabele.
8. Bezbednosna zaglavlja, rate limit, E2E testovi, README.
9. Završna provera: prođi kroz `reference/apps-script/Index.html` i `Code.gs` funkciju po funkciju i napravi mi tabelu "stara funkcionalnost → gde je u novoj aplikaciji". Ništa ne sme da ostane bez para.

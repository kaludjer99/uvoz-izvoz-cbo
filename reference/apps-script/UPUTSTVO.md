# Uvoz kontrolora: postavljanje

Treba ti oko 10 minuta. Sve radiš sa svog Google naloga.

## 1. Tabela i skripta

1. Napravi novu praznu Google tabelu (npr. "Uvoz kontrolora 2026").
2. U tabeli: **Extensions > Apps Script**.
3. U editoru:
   - Obriši sadržaj fajla `Code.gs` i nalepi ceo `Code.gs` odavde.
   - **+ > HTML**, nazovi ga tačno `Index` i nalepi ceo `Index.html`.
   - Još jednom **+ > HTML**, nazovi ga tačno `Mapa` i nalepi ceo `Mapa.html` (granice opština za mapu, oko 300 KB).
   - **Project Settings** (zupčanik levo) > uključi **Show "appsscript.json" manifest file in editor**. Vrati se u Editor, otvori `appsscript.json` i zameni sadržaj fajlom `appsscript.json` odavde.
4. Gore izaberi funkciju **setup** i klikni **Run**. Odobri pristup kad Google pita.
   U tabeli će se pojaviti listovi `Zahtevi`, `Korisnici`, `Opstine` i `Log`, a ti si u `Korisnici` upisan kao admin.

## 2. Objavljivanje

1. **Deploy > New deployment**, tip **Web app**.
2. **Execute as: User accessing the web app**
3. **Who has access: Anyone with Google account**
4. **Deploy** i kopiraj link (završava se na `/exec`). Taj link šalješ ljudima.

"Anyone with Google account" ne znači da bilo ko vidi podatke. Aplikacija čita tabelu kao osoba koja je otvorila link, pa radi samo onima s kojima je tabela podeljena.

## 3. Dodavanje ljudi

**A) Čovek sam traži pristup (Google "Request access")**
1. Pošalješ mu link aplikacije.
2. On vidi "Nemaš pristup" i dugme **Zatraži pristup**. Dugme otvara tabelu, gde Google prikaže svoje dugme **Request access**. On ga klikne.
3. Tebi stiže Google mejl "... is requesting access". Klikneš **Share** (Deli), izabereš **Editor** i potvrdiš. Važno je da bude Editor, jer Viewer ne može ništa da sačuva.
4. On ponovo otvori link aplikacije i izabere svoju opštinu. Ako je regionalni koordinator, ti mu na kartici **Pristup** > **Izmeni** dodeliš region.

Dugme "Zatraži pristup" zna link tabele čim ti prvi put otvoriš aplikaciju (ili ponovo pokreneš `setup`). Ništa ne moraš da podešavaš.

**B) Ti ga dodaš direktno**
Na kartici **Pristup** klikni **+ Dodaj korisnika**, upiši mejl i opštinu.

**Uklanjanje:** na kartici Pristup, **Ukloni pristup**. Od sledećeg otvaranja vidi samo "Nemaš pristup". Podaci koje je uneo ostaju.

**Prvi ulazak:** Google će novog korisnika pitati za dozvolu i verovatno prikazati upozorenje "Google hasn't verified this app". Tada klikne **Advanced > Go to ... (unsafe)** i **Allow**. To je normalno za interne skripte i radi se samo jednom.

Napomena: svako ko ima pristup može da otvori i samu tabelu. Listovi imaju upozorenje "Menjaj kroz aplikaciju", ali ga ne sprečavaju. Ako neko ručno unese loš JMBG, aplikacija će ga i dalje označiti crvenim u pregledu.

## Zahtev za pristup preko Google forme (nije obavezno)

Umesto Google "Request access" možeš koristiti i formu: tada zahtevi stižu na karticu Pristup sa dugmićima Odobri/Odbij. Ako upišeš link forme u `formaZaPristup`, dugme vodi na formu umesto na tabelu.

1. U tabeli: **Tools > Create a new form** (Alatke > Napravi novi obrazac). Google pravi formu povezanu sa ovom tabelom.
2. U formi napravi tri pitanja, tačno ovako nazvana:
   - **Ime i prezime** (kratak odgovor, obavezno)
   - **Opština** (kratak odgovor, obavezno)
   - **Napomena** (pasus, nije obavezno)
3. **Settings > Responses > Collect email addresses: Verified.** Ovo je važno: tako forma traži prijavu i sama upisuje pravi mejl.
4. U tabeli se pojavio novi list ("Form Responses 1" ili "Odgovori na obrazac 1"). Preimenuj ga u **Zahtevi za pristup**.
5. U formi klikni **Send**, ikonica linka, kopiraj link. U `Code.gs`, na vrhu, upiši ga u `formaZaPristup: 'https://forms.gle/...'`, sačuvaj i objavi novu verziju (Deploy > Manage deployments > olovka > New version).
6. Ako želiš mejl kad stigne novi zahtev: u formi **Responses > ⋮ > Get email notifications for new responses**.

Forma je dostupna svakome ko ima link, ali samo upisuje zahtev. Ko je popuni ne vidi nikakve podatke dok ga ne odobriš.

## 4. Admin

Admin (kolona **Admin = Da** u listu `Korisnici`, ili štikla "Admin" pri odobravanju) dobija:
- karticu **Pristup** za odobravanje, dodavanje i uklanjanje ljudi,
- izbor "Radim kao" u zaglavlju, pa može da pravi zahteve i unosi ljude u ime bilo koje opštine,
- izmenu bilo kog unosa i izvoz cele mreže.

Ako neko ima pogrešnu opštinu, ispraviš mu je na kartici Pristup, dugme **Izmeni**.

## Regionalni koordinator

Na kartici **Pristup** > **Izmeni** (ili pri odobravanju) izabereš region u polju **Regionalni koordinator**. Takav korisnik:
- u zaglavlju ima **Radim kao** sa opštinama samo iz svog regiona i može da pravi zahteve, unosi ljude, štiklira kontakte i izvozi u ime bilo koje od njih,
- ne može da radi u ime opština van svog regiona (to proverava i server, ne samo meni),
- dobija mapu i pregled otvorene na svom regionu i dugme **Izvezi region**,
- ne vidi karticu Pristup (to ostaje samo za admina).

Region se upisuje u kolonu **Koordinator regiona** u listu `Korisnici`.

## 5. Kako radi

| Ko | Gde | Šta radi |
|---|---|---|
| Opština kojoj trebaju ljudi | **Moji zahtevi** | Pravi zahtev: funkcija, broj ljudi, prioritet, mogućnost glasanja. Može imati više zahteva sa različitim prioritetima. **Izmeni** menja ceo zahtev ili odvaja deo otvorenih mesta u novi zahtev sa drugim podešavanjima. Vidi ko je dodeljen, ko ima neispravne podatke, štiklira u prvoj koloni koga je kontaktirala i piše komentar. "Izvezi sve dobijene" daje sve osobe dobijene za zahteve opštine (kolone istim redom kao stara tabela), za kopiranje u Sheets/Excel ili kao CSV fajl. Admin u "Pregledu" može da izveze celu mrežu ili jedan region. |
| Opština koja daje ljude | **Kome trebaju ljudi** | Mapa i lista svih zahteva drugih opština sa slobodnim mestima (prioritetni prvi). Klik na opštinu na mapi filtrira listu i klikom "Dodaj osobu" upisuje čoveka. Ko prvi upiše, njegovo je mesto. |
| Opština koja daje ljude | **Ljudi koje dajemo** | Spisak svih ljudi koje je dala, sa oznakom šta fali. Može da izmeni ili povuče osobu (mesto se ponovo otvara). |
| Svi | **Pregled i mapa** | Koliko je traženo, popunjeno i kompletno po opštini, i spisak grešaka sa opštinom koja treba da ih ispravi. |
| Regionalni koordinator | sve kartice | Isto kao opština, ali preko "Radim kao" bira bilo koju opštinu svog regiona. |
| Admin | **Pristup** | Zahtevi za pristup (Odobri/Odbij), spisak korisnika, dodavanje i uklanjanje pristupa. |

**Provere pri unosu:**
- JMBG: 13 cifara, ispravan datum rođenja, kontrolna cifra, punoletstvo. Neispravan JMBG ne može da se sačuva.
- Isti JMBG ne može biti unet dva puta (ni u različitim opštinama).
- Telefon se svodi na oblik +381..., a neobičan format se označi za proveru.
- Mejl mora imati ispravan oblik.
- Unos je "kompletan" kad ima ime, prezime, ispravan JMBG i telefon.

## 6. Izmene koda kasnije

Ako promeniš kod: **Deploy > Manage deployments > olovka > Version: New version > Deploy**. Link ostaje isti.

Spiskovi za funkcije, prioritete, glasanje i obuku su na vrhu `Code.gs` (`CONFIG`). Opštine i regioni (šest operativnih regiona) su u listu `Opstine` i menjaju se direktno u tabeli. Kosovo i Metohija je samo na mapi, uokviren kao ostali regioni, ali nije region za razmenu ljudi.

## Ako nešto ne radi

- **Svi dobijaju "Nemaš pristup", čak i ti:** proveri da je deployment "Execute as: User accessing the web app" i da su HTML fajlovi nazvani tačno `Index` i `Mapa`.
- **Greška o dozvolama (scope) posle izmene manifesta:** obriši `appsscript.json` izmene i pusti Google da sam odredi dozvole. Radiće i tako, samo će ekran sa dozvolama tražiti širi pristup tabelama.
- **Greška o dozvolama kad klikneš Odobri ili Ukloni pristup:** u `appsscript.json` zameni `spreadsheets.currentonly` sa `spreadsheets`, sačuvaj i objavi novu verziju.
- **Poruka "Neko drugi upravo upisuje podatke":** dva čoveka su kliknula u istoj sekundi. Samo ponovi.

## Mapa

Granice opština su iz javnih podataka RGZ-a (preuzeto iz github.com/Dejan11/serbia-elections) i pojednostavljene da fajl bude mali. Opštine iz lista `Opstine` su povezane sa mapom po imenu, pa ako tamo preimenuješ neku opštinu, ona se na mapi više neće bojiti.

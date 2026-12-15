# Nasazení aplikace Fantomas a Medour ve firmě

Aplikace je jen statická stránka (`index.html` + obrázky). Nemá vlastní server a data neposílá autorovi.
Každá firma si spustí **vlastní kopii** a napojí ji na **své úložiště**. Správcem osobních údajů je firma.

## 1. Vlastní kopie aplikace

Zvol jednu možnost:

- **Vercel** – na GitHubu udělej kopii repozitáře (Fork nebo „Use this template“), na vercel.com dej *Add New → Project* a vyber ji. Bez build kroku, Framework *Other*.
- **Intranet / vlastní web** – nahraj `index.html`, `demo/` a `config.json` na libovolný webový server (IIS, nginx, SharePoint site s povolenými HTML soubory nepoužívej – blokuje skripty).
- **Společně se serverem API** – server ze složky `server/` umí aplikaci zobrazit sám (proměnná `STATIC`), viz bod 3.

## 2. Výběr úložiště

| Úložiště | Co firma potřebuje | Přihlášení uživatelů |
| --- | --- | --- |
| SQL databáze (MS SQL, PostgreSQL, MySQL) | Server s Node.js 22 a přístupem k databázi | Klíč API (v config.json) |
| Excel v OneDrive / SharePointu | Microsoft 365, registrace aplikace v Microsoft Entra | Firemní účet Microsoft |
| Google Sheets | Google Workspace, OAuth klient v Google Cloud | Účet Google |
| Jen toto zařízení | nic | – (data jen v jednom prohlížeči, pro test) |

Úložiště se nastaví v aplikaci: **Nastavení → Ukládání dat → Úložiště dat** → Typ, parametry → *Otestovat připojení* → *Vytvořit strukturu* → (*Převést data sem*) → *Uložit a použít*.
Aby se nemuselo nastavovat každé zařízení, ulož nastavení do `config.json` (bod 4).

## 3. SQL databáze přes REST API

Prohlížeč se k databázi připojit nesmí (heslo by viděl každý). Proto mezi aplikaci a databázi patří malý server – je ve složce `server/`.

```bash
cd server
npm install            # stáhne ovladač pro MS SQL / PostgreSQL / MySQL (pro SQLite není potřeba)
API_KEY=dlouhy-nahodny-klic \
DB="mssql://uzivatel:heslo@sql.firma.local/fantomas?trust=true" \
CORS_ORIGIN=https://fantomas.firma.cz \
node server.mjs
```

- `DB` – `sqlite:./fantomas.db`, `postgres://…`, `mssql://…` nebo `mysql://…`. Heslo k databázi zůstává jen na serveru.
- `API_KEY` – klíč, který aplikace posílá. Vygeneruj dlouhý náhodný řetězec.
- `CORS_ORIGIN` – adresa, na které běží aplikace. Když server aplikaci zobrazuje sám (`STATIC=..`), není potřeba.
- Tabulky `fm_docs`, `fm_records`, `fm_files` se vytvoří samy při startu.
- Server provozuj za HTTPS (reverzní proxy IIS / nginx) a ideálně jen ve firemní síti nebo za firemním přihlášením – klíč API je uložený v aplikaci, takže ho zná každé zařízení.

Tabulka `fm_records` má jeden řádek na záznam (čas, datum, hodina, osoba, projekt, zóna, výstup, kód, x, y, stav, zařízení) a dá se přímo napojit na Power BI nebo Excel.

## 4. config.json

Soubor `config.json` vedle `index.html` nastaví úložiště všem zařízením. Vzor je v `config.example.json`:

```json
{
  "storage": { "type": "rest", "url": "https://fantomas-api.firma.cz", "key": "dlouhy-nahodny-klic" },
  "lock": true
}
```

- `type`: `rest` | `excel` | `sheets` | `local`
- Excel: `{"type":"excel","client":"<ID aplikace>","tenant":"<ID tenanta>","file":"Fantomas/data.xlsx"}` – `file` je cesta v OneDrive přihlášeného uživatele nebo odkaz na soubor v SharePointu.
- Google Sheets: `{"type":"sheets","client":"<ID klienta>.apps.googleusercontent.com","sheet":"<ID nebo odkaz na tabulku>"}`
- `lock: true` – úložiště nepůjde v zařízení změnit.

Text pro config.json ukáže i aplikace: Nastavení → Ukládání dat → *config.json pro nasazení ve firmě* (klíč API je tam nahrazen zástupným textem).

## 5. Excel v OneDrive / SharePointu (Microsoft 365)

1. Microsoft Entra admin center → *App registrations → New registration*.
   - Typ účtu: *Accounts in this organizational directory only*.
   - Redirect URI: platforma **Single-page application (SPA)**, adresa aplikace (např. `https://fantomas.firma.cz/`).
2. *API permissions* → Microsoft Graph → Delegated: `Files.ReadWrite`, `Sites.ReadWrite.All` → *Grant admin consent*.
3. Zkopíruj *Application (client) ID* a *Directory (tenant) ID*.
4. Vytvoř prázdný sešit Excel (např. `Fantomas/data.xlsx`) a nasdílej ho lidem, kteří budou zaznamenávat (úprava).
5. V aplikaci vyplň ID a soubor → *Otestovat* → *Vytvořit strukturu* (vzniknou listy a tabulky **Data** a **Zaznamy**).

Obrázky projektů se ukládají do složky `fantomas-obrazky` vedle sešitu.
Vhodné do desítek tisíc záznamů; pro větší provoz použij SQL.

## 6. Google Sheets

1. console.cloud.google.com → nový projekt → *APIs & Services → Library*: zapni **Google Sheets API** a **Google Drive API**.
2. *OAuth consent screen*: typ *Internal* (Google Workspace).
3. *Credentials → Create credentials → OAuth client ID* → typ *Web application*, *Authorized JavaScript origins* = adresa aplikace.
4. Vytvoř prázdnou tabulku Google a nasdílej ji lidem, kteří budou zaznamenávat.
5. V aplikaci vyplň ID klienta a odkaz na tabulku → *Otestovat* → *Vytvořit strukturu*.

Přihlášení Google platí hodinu; pak aplikace požádá o nové přihlášení.

## 7. GDPR – co firma musí zajistit

- Informovat zaměstnance, že aplikace ukládá jejich jméno a čas záznamu, a proč.
- Určit dobu uchování; staré záznamy maže Admin v **Záznamy → období od – do → Smazat vybrané**.
- **Právo na výmaz**: Nastavení → Osoba → **Anonymizovat** – jméno se ve všech záznamech nahradí „Anonymní“ a osoba se odebere; statistiky zůstanou.
- Přístupy řídit firemními účty (Microsoft, Google) nebo sítí (server API).
- Konkrétní nastavení projít s pověřencem pro ochranu osobních údajů.

## Poznámka k verzi na claude.ai

Ve verzi aplikace na claude.ai se k vlastnímu úložišti připojit nelze – prohlížeč tam nepustí spojení mimo Claude. Tam funguje jen sdílená databáze na Claude. Pro firmy slouží vlastní nasazení podle tohoto návodu.

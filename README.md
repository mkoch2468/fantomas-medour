# Fantomas a Medour

> Aplikace je oddělená od dat (GDPR): každá firma si ji spustí u sebe a napojí na své úložiště – viz [NASAZENI.md](NASAZENI.md).

Aplikace pro mobil a tablet: uživatel klikne do zóny na obrázku nebo výkresu, potvrdí volbu a po 5s odpočtu (s možností Zrušit) se do databáze uloží **uživatel, položka a aktuální datum a čas**. Data slouží pro statistické přehledy.

Výchozí ukázková scéna: fotka se dvěma auty, kde **Citroën = Fantomas** a **Mercedes = Medour**.

## Obsah repozitáře

| Cesta | Popis |
|---|---|
| `index.html` | **Aplikace 3.7** – lišta (logo, projekt a jméno, Záznamy, Přehledy, Nastavení), pod ní obrázek přes celou plochu. Nastavení: Osoba (úrovně, hesla, anonymizace), Projekt, Ukládání dat (včetně výběru úložiště). Export a mazání záznamů je v Záznamech. |
| `server/` | Vzorový server REST API pro SQL databázi (MS SQL, PostgreSQL, MySQL, SQLite) |
| `NASAZENI.md` | Návod k nasazení ve firmě a napojení na Excel, Google Sheets nebo SQL |
| `config.example.json` | Vzor souboru `config.json`, kterým firma nastaví úložiště všem zařízením |
| `prototyp.html` | Funkční prototyp (jedna scéna, dvě zóny, potvrzení, odpočet, uživatelé, záznamy, export CSV). Data ukládá do prohlížeče zařízení. Stačí otevřít v prohlížeči. |
| `podklady/zadani.md` | Původní zadání |
| `podklady/Fantomas a Medour.jpg` | Fotka ukázkové scény (4000 × 3000 px) |
| `podklady/OptiCen logo.png` | Logo do hlavičky aplikace |
| `podklady/zony-fantomas-medour.json` | Zóny ukázkové scény jako polygony v poměrných souřadnicích 0–1 |

## Specifikace

Podrobná specifikace je v osmi dokumentech Claude Docs:

1. [Princip, výchozí nastavení a titulní stránka](https://claude.ai/artifact/EiU8h3KB6UAbDQpddGvRur)
2. [Funkce aplikace](https://claude.ai/artifact/5H7WsjErSTSGEDLNwJWH73)
3. [Datový model](https://claude.ai/artifact/5hnUHLSS14CkJZL4oLH3n1)
4. [Kam ukládat data](https://claude.ai/artifact/CgcnxFD3C5dtKRBRfANMq3)
5. [Statistické přehledy](https://claude.ai/artifact/HCDFpVP2BiGu25YQmPanaR)
6. [Na co nezapomenout](https://claude.ai/artifact/B4YFm2eG7VkpsR5HdoXkPQ)
7. [Možnosti realizace a tvorba pro mobil a tablet](https://claude.ai/artifact/4LTUdi4XquMpF8d8qiuSqA)
8. [Otevřené otázky](https://claude.ai/artifact/Tfkurgomwuxg4gX3F66p1e)

### Shrnutí

- **Scéna** = obrázek nebo výkres, **zóna** = pojmenovaná oblast ve scéně (polygon, obdélník, kruh), **záznam** = jeden klik (kdo, kdy, scéna, zóna, souřadnice x/y).
- Zóny se ukládají v poměrných souřadnicích, aby seděly na každém displeji, a verzují se.
- Tabulky: `uzivatele`, `sceny`, `zony`, `zaznamy` (jeden řádek = jeden klik, vhodné pro Excel a Power BI).
- Ukládat i souřadnice kliku a zrušené pokusy; názvy zóny a uživatele i jako text.
- Doporučená cesta pro mobil a tablet: webová aplikace instalovatelná na plochu (PWA) s offline režimem a sdílenou databází.

## Spuštění prototypu

Otevři `prototyp.html` v prohlížeči na počítači, telefonu nebo tabletu. V Nastavení přidej uživatele a pak klikej na auta.

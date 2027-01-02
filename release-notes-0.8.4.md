# EVE 0.8.4 · EVE Fit 0.1.4

## Ogólne
Poprawki po testach emulatorowych wersji 0.8.3. Naprawy dopasowania produktów w EVE Fit, stabilności przewijania czatu oraz numeru wersji aplikacji na wydaniu 0.8.3 (tag `v0.8.3` zawierał `app.json` z wersją 0.8.2).

---

## Naprawione błędy

### EVE Fit — dopasowanie produktów do zapytania
- **Problem**: zapytanie "masło" dopasowywało "masło orzechowe" / "masło klarowane", "ser" — "ser topiony", "mleko" — "mleko kokosowe" itd. Wynikało to z pokrycia wyłącznie tokenów zapytania bez kary za dodatkowe tokeny produktu.
- **Naprawa**: punktacja zamieniona na symetryczne pokrycie tokenów (F1-podobne) z karą za dodatkowe tokeny produktu. Dla krótkich zapytań, które dopasowywały sufiks zmieniający kategorię (orzechowe, roślinne, kokosowe, migdałowe, klarowane, topiony, bezglutenowy itd.), wynik jest karany.
- **Wymagane progi**: 0.7 (1 token), 0.65 (2 tokeny), 0.5 (3+ tokeny); `MATCH_THRESHOLD` podniesiony z 0.55 do 0.6.
- **Testy regresji**: masło ≠ orzechowe/roślinne/migdałowe/klarowane; mleko ≠ kokosowe/migdałowe/czekoladowe; chleb ≠ bezglutenowy; ser ≠ topiony; dokładne nazwy nadal dopasowują się poprawnie (1.0).

### EVE Fit — produkty lokalne
- Rozszerzono wbudowaną bazę produktów (jaja, nabiał, pieczywo, ryż, makaron, kasze, płatki, mięso, ryby, warzywa, owoce, tłuszcze, orzechy, inne) oraz mapę aliasów („jajecznica”, „ser żółty”, „chleb tostowy” itd.).
- Zapytania, których baza Open Food Facts nie obsługuje niezawodnie, znajdują produkt lokalnie.

### Czat — przewijanie
- Auto-przewijanie tylko przy faktycznym dociśnięciu do dna (próg 24 px) i poza przeciąganiem/rozpędem.
- `scrollEventThrottle` 16; przełączanie stanów `userScrollingRef` / `momentumScrollingRef`.
- Gest swipe-back wymaga `dx > 24 px` i `dx > 2.5 * dy` — pionowe przeciąganie nie wraca już do poprzedniego ekranu.

### Wersja aplikacji
- `app.json` / `versionCode` zaktualizowane do `0.8.4` / `19`. Wydanie 0.8.3 miało w `app.json` wersję 0.8.2 — 0.8.4 naprawia numer.

---

## Utwardzenie / jakość

- Dodano test spójności wersji `package.json` = manifest pluginu EVE Fit.
- EVE Fit podniesiony do wersji `0.1.4` (`package.json`, manifest).

---

## Weryfikacja jakości

| Sprawdzenie | Wynik |
|-------------|-------|
| `pnpm test` | 200 testów passed (plugin-sdk 21, core 89, plugin-eve-fit 74, opencode-adapter 12, runtime 4) |
| `pnpm typecheck` | 0 błędów (8 workspace projects) |
| `pnpm check:mcp` | OK (130 plików zeskanowanych) |
| `gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a` | `BUILD SUCCESSFUL`, APK arm64-v8a 108,7 MB |
| `aapt dump badging` | `versionName='0.8.4'`, `versionCode='19'`, `native-code: 'arm64-v8a'` |
| `apksigner verify --print-certs` | podpis release zweryfikowany, SHA-256 zgodny z dokumentacją |

---

## Instalacja

1. Pobierz podpisane APK z tego wydania (`EVE-0.8.4-arm64.apk`, arm64-v8a).
2. Zainstaluj na Androidzie (arm64-v8a).
3. Otwórz EVE → Ustawienia → Wtyczki → EVE Fit → aktywuj.

---

## Wersje

- Aplikacja EVE: **0.8.4** (`versionCode` 19)
- Plugin EVE Fit: **0.1.4**
- OpenCode (wbudowany): 2.7.0 (arm64-v8a)

---

## Źródła

- Kod: `git tag v0.8.4`
- Repozytorium: https://github.com/Grzesi-code/ProjektEVE

<p align="center">
  <img src="brand/png/eve-logo-horizontal-transparent-1200x480.png" width="440" alt="EVE — Twój asystent. Twój telefon." />
</p>

<h3 align="center">Asystent AI, który rozmawia z Twoim telefonem, a nie z cudzym serwerem.</h3>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencja-MIT-white?style=flat-square" alt="MIT" /></a>
  <img src="https://img.shields.io/badge/platform-Android-black?style=flat-square" alt="Android" />
  <img src="https://img.shields.io/badge/konto-nie%20wymagane-D71921?style=flat-square" alt="bez konta" />
  <img src="https://img.shields.io/badge/telemetria-0-black?style=flat-square" alt="zero telemetrii" />
</p>

---

**EVE** to aplikacja-asystent na Androida. Model jest wywoływany przez **OpenCode uruchomiony
na Twoim telefonie** (`127.0.0.1`). Rozmowy, pamięć i klucze pozostają na urządzeniu.

```text
EVE  →  OpenCode na telefonie  →  model (Twój klucz)  →  odpowiedź
```

## Co potrafi

| Funkcja | Opis |
|---|---|
| **Czat** | streaming, markdown, „myślenie”, karty narzędzi, ponawianie, zmiana modelu |
| **Tryby** | Sieć (websearch/webfetch), Myślenie, Deep Research — osobno dla każdej rozmowy |
| **Załączniki** | zdjęcia i pliki do 600 MB (maks. 30 na wiadomość; powyżej 50 MB wymagane potwierdzenie), lokalizacja GPS lub miejsce z mapy |
| **Mapa** | piny zapisane lokalnie, OpenStreetMap, bez klucza API |
| **Pamięć** | profil, fakty, streszczenia rozmów — w prywatnym katalogu aplikacji |
| **BYOK** | OpenAI, Anthropic, Google, OpenRouter, OpenCode Zen, NVIDIA NIM |
| **Dane** | zajętość pamięci, eksport rozmów do JSON, czyszczenie kategorii |
| **Wtyczki** | opcjonalne moduły instalowane za zgodą (Ustawienia → Wtyczki); pierwsza: **EVE Fit** — dziennik posiłków (ręcznie lub ze zdjęcia z konfiguratorem AI), bilans kalorii i makro z bazy produktów, plan żywieniowy z ankietą, listą zakupów, powiadomieniami i widżetem, kalkulator BMI/BMR/TDEE z historią ważenia, plany treningowe z timerem przerw, czat „Fit" |

**Nie jest to IDE** — bez terminala, gita i repozytoriów. To codzienny asystent.

## Instalacja

1. Pobierz najnowsze APK z [Releases](https://github.com/Grzesi-code/ProjektEVE/releases)
   (`EVE-<wersja>-arm64.apk`).
2. Zainstaluj (Android wymaga zgody na instalację z nieznanych źródeł).
3. Uruchom — silnik startuje sam, darmowy model działa od razu, bez klucza.

Wymagany telefon: **Android 8+ (arm64)**. APK-i z GitHuba są podpisywane własnym kluczem wydania
EVE (od `0.6.3`) — odcisk palca do weryfikacji jest w [`SECURITY.md`](SECURITY.md). Wersje
F-Droid pojawią się, gdy tylko przejdą wymagane tam buildy.

## Prywatność

- **Zero serwerów EVE.** Nie ma kont, subskrypcji, analityki, reklam, crash-reportów.
- **Wszystko lokalnie.** Rozmowy, pamięć, klucze i piny leżą w prywatnym katalogu aplikacji.
  Dane zainstalowanych wtyczek (np. EVE Fit) również — a ich usunięcie kasuje dane trwale.
- **Na zewnątrz wychodzą tylko:** zapytania do providera modelu, zapytania wyszukiwania
  (jeśli włączysz Sieć), kafelki mapy z OpenStreetMap (jeśli otworzysz mapę) oraz — po
  zainstalowaniu EVE Fit — nazwy produktów do bazy Open Food Facts (bez zdjęć i profilu).
- Szczegóły: [`PRIVACY.md`](PRIVACY.md).

## Budowanie z kodu

Node 22+ (patrz `engines` w `package.json`), pnpm (wersja z `packageManager`, obecnie
`pnpm@12.31.0`), JDK 17, Android SDK (platforma 36). Binarki silnika (`libopencode.so`,
`libripgrep.so`) nie są w repo — patrz [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

```bash
pnpm install
pnpm test && pnpm typecheck && pnpm check:mcp

cd apps/mobile && pnpm prebuild && cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## Identyfikacja

Znak EVE to litera **E z trzech pigułek rozmowy** i czerwoną kropką aktywnego asystenta.
Arkusz marki, kolory, typografia i pliki SVG/PNG: [`brand/README.md`](brand/README.md).

<p align="center">
  <img src="brand/png/eve-icon-rounded-1024.png" width="88" alt="ikona" />
  &nbsp;&nbsp;&nbsp;
  <img src="brand/png/eve-mark-1024.png" width="88" alt="znak" />
  &nbsp;&nbsp;&nbsp;
  <img src="brand/png/eve-monochrome-1024.png" width="88" alt="monochrom" />
</p>

## Wydania

Każde wydanie na [Releases](https://github.com/Grzesi-code/ProjektEVE/releases) ma:

- `EVE-<wersja>-arm64.apk` — APK podpisany kluczem release EVE (weryfikacja odcisku palca
  w [`SECURITY.md`](SECURITY.md)),
- `EVE-<wersja>-brand.zip` — grafiki marki (ikona, znak, monochrom, logo, baner, arkusz; PNG + SVG).

[`CHANGELOG.md`](CHANGELOG.md) — SemVer (`X.Y.Z`), bez sufiksów, nigdy nie nadpisujemy wydanej wersji.

## Repozytorium publiczne

Repozytorium jest **publiczne** — każdy może je sklonować, przejrzeć historię commitów i pobrać
wydania. Przed każdym `git add`, commitem i push’em należy **dwukrotnie zweryfikować** zawartość
zmian (`git status`, `git diff --cached`).

Nie wolno commitować: kluczy API (OpenAI, Anthropic, Google, OpenRouter, NVIDIA NIM, Exa itd.),
plików `.env`, keystore’ów i haseł (`keystore/`, `keystore.properties`, `*.jks`, `*.keystore`),
logów, zrzutów rozmów, danych osobowych ani lokalnych ścieżek (`C:\Users\...`), artefaktów
budowania (`node_modules/`, `dist/`, `build/`, `*.apk`, `apps/mobile/android/`). Lokalne
dokumenty robocze (`docs/`), wydania (`dist/`) i materiał do podpisu (`keystore/`) są ignorowane
przez `.gitignore` i nie trafiają do repozytorium.

Usunięcie pliku w kolejnym commicie **nie usuwa go z historii** — w razie wycieku należy
unieważnić klucz i wyczyścić historię (`git filter-repo` lub BFG). Zasady współpracy i listę
kontrolną przed PR-em zawiera [`CONTRIBUTING.md`](CONTRIBUTING.md), a wymagania dla asystentów AI
— [`AGENTS.md`](AGENTS.md).

## Licencja i zastrzeżenia

- **MIT** — [`LICENSE`](LICENSE), Copyright (c) 2026 Grzesi-code. Kod, buildy i APK są otwarte;
  bez „open core”.
- **Znaki towarowe.** MIT obejmuje kod, nie udziela licencji na znak EVE. Używaj go tylko jako
  nazwy projektu.
- **Bez gwarancji.** Dostarczane „AS IS”, bez rękojmi (patrz LICENSE).
- **Zależności.** Silnik (OpenCode), ripgrep, Leaflet, kafelki OpenStreetMap i fonty mają własne
  licencje — [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), [`NOTICES-OSM.md`](NOTICES-OSM.md).
- **Zgłoszenia luk bezpieczeństwa:** [`SECURITY.md`](SECURITY.md).

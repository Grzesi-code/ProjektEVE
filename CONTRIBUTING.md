# Współpraca przy EVE

Dzięki, że chcesz pomóc! EVE jest **publiczne** (MIT), a każdy commit, tag i wydanie zostaje w
repozytorium na zawsze. Dlatego obowiązuje jedna nadrzędna zasada:

> **Dwa razy sprawdzaj, co wrzucasz do repo.**

## Zanim cokolwiek trafi do repo

Przed każdym `git add`, commitem i push’em:

1. `git status` — czy nie ma plików, których tam nie miało być?
2. `git diff --cached` — przeczytaj **cały** diff, który zaraz trafi do historii.
3. Sprawdź, czy nie dodałeś/łaś:
   - kluczy API i tokenów (OpenAI, Anthropic, Google, OpenRouter, NVIDIA NIM `nvapi-...`, Exa, GitHub itd.),
   - plików `.env` / `.env.*`, `secrets.json`, `keystore.properties`, `*.keystore`, `*.jks`,
     `*.p12`, `*.p8`, `*.key`, `*.pem`,
   - haseł (także w testach i komentarzach — używaj oczywistych wartości zastępczych),
   - zrzutów rozmów, logów, screenów z prawdziwymi danymi, nazw urządzeń, numerów telefonu,
     adresów e-mail (poza publicznym kontaktem w `SECURITY.md`) i danych osobowych,
   - lokalnych ścieżek (`C:\Users\...`, `/home/...`, nazw komputerów),
   - artefaktów budowania: `node_modules/`, `dist/`, `build/`, `*.apk`, `*.aab`, `.gradle/`,
     `apps/mobile/android/`, `docs/`.
4. Nie używaj `git add -f` ani `git add .` bez sprawdzenia `.gitignore`. Katalogi `docs/`,
   `dist/`, `keystore/`, `node_modules/` i `apps/mobile/android/` mają zostać lokalne.
5. Jeśli masz zainstalowane narzędzia, uruchom skan sekretów:
   `gitleaks git .` oraz `gitleaks dir .` (katalog roboczy zgłosi lokalne pliki z hasłami, których
   **nie wolno** commitować — to normalne, dopóki są w `.gitignore`).

### Co zrobić, gdy sekret już trafił do commita

Usunięcie pliku w kolejnym commicie **nie wystarcza** — zostaje w historii. Kolejność:

1. **Unieważnij / obróć klucz** u dostawcy (to jest najważniejsze).
2. Wyczyść historię (`git filter-repo` lub BFG Repo-Cleaner) i wypchnij z `--force`.
3. Poinformuj w zgłoszeniu bezpieczeństwa ([`SECURITY.md`](SECURITY.md)).

## Zasady dla asystentów AI

Jeśli jesteś AI edytującą to repozytorium:

- **Nie edytuj `.gitignore` bez wyraźnej zgody użytkownika.** Każda zmiana tego pliku wymaga
  świadomej decyzji człowieka — od niego zależy, co wycieknie do publicznego repo.
- Nie dodawaj plików z `git add -f` ani nie omijaj `.gitignore` bez wyraźnej zgody użytkownika.
- Nie commituj i nie pushuj sekretów, keystore’ów, `docs/`, `dist/` ani danych osobowych.
- Przed commitem pokaż użytkownikowi `git status` i `git diff --cached` do akceptacji.

## Zakres projektu

Zasady EVE: wszystko działa lokalnie na telefonie, zero serwerów EVE, zero kont, zero telemetrii.
OpenCode jest lokalnym backendem, a EVE klientem czatu.

- **Pluginy i EVE Fit są na razie w fazie planowania** — nie ma ich jeszcze w kodzie ani w API.
  Nie dodawaj dokumentacji ani przykładów opisujących je jako działającą funkcję, dopóki nie
  zostaną zaimplementowane.
- Nie dodawaj zależności wymagających hostingu, konta użytkownika ani telemetrii.
- `packages/core` nie może importować `@opencode/client` ani zależeć od MCP
  (`pnpm check:mcp` to sprawdza).

## Środowisko

- Node 22+ (`engines` w `package.json`), pnpm w wersji z `packageManager`
  (`pnpm@12.31.0`), JDK 17, Android SDK (platforma 36).
- Zależności: `pnpm install`.

Przed PR-em uruchom:

```bash
pnpm test
pnpm typecheck
pnpm check:mcp
```

Build wydania (arm64):

```bash
cd apps/mobile
pnpm prebuild
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Podpis release wymaga lokalnego `keystore.properties` i keystore’a — szczegóły tylko dla
maintainera (lokalne `docs/RELEASE-SIGNING.md`). Bez nich build wyjdzie podpisany kluczem debug
i nie nadaje się na wydanie. Nie commituj keystore’a ani `keystore.properties`.

## Pull requesty

- Jeden PR = jedna logiczna zmiana; opis: co i dlaczego.
- Uzupełnij checklistę w szablonie PR.
- Zmiany widoczne dla użytkownika dopisz do `CHANGELOG.md` (sekcja `Unreleased`).
- Aktualizuj `README.md`, jeśli zmieniasz instalację, budowanie lub zachowanie aplikacji.
- Testy jednostkowe: `packages/*/test`. Testy integracyjne adaptera wymagają lokalnego silnika
  (`EVE_IT_URL`, `EVE_IT_PASSWORD`) i są domyślnie pomijane.

## Wydania (dla maintainera)

1. Podbij wersję w `package.json`, `apps/mobile/package.json`, `apps/mobile/app.json`
   (i `versionCode`), dopisz wpis w `CHANGELOG.md`.
2. Tag `vX.Y.Z` (SemVer, bez sufiksów) i push tagu.
3. GitHub Release z tagiem `vX.Y.Z`, w treści krótki changelog, a jako assety:
   `EVE-<wersja>-arm64.apk` (podpisany kluczem release) oraz `EVE-<wersja>-brand.zip`.
4. Aktualizacje w aplikacji czytają najnowszy Release z GitHuba — nie nadpisuj wydanej wersji.

## Licencja

Wnosząc wkład, zgadzasz się na udostępnienie go na licencji MIT (patrz [`LICENSE`](LICENSE)).

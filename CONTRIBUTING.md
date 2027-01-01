# Współpraca przy EVE

EVE jest projektem **publicznym** na licencji MIT. Każdy commit, tag i wydanie pozostaje w
repozytorium na stałe, dlatego przed każdą publikacją zmian należy **dwukrotnie zweryfikować**
ich zawartość.

## Zanim zmiana trafi do repozytorium

Przed każdym `git add`, commitem i push’em:

1. Uruchomić `git status` i upewnić się, że w zestawie zmian nie ma nieoczekiwanych plików.
2. Przejrzeć cały wynik `git diff --cached` (wszystko, co trafi do historii).
3. Sprawdzić, czy zmiana nie zawiera:
   - kluczy API i tokenów (OpenAI, Anthropic, Google, OpenRouter, NVIDIA NIM `nvapi-...`, Exa, GitHub itd.),
   - plików `.env` / `.env.*`, `secrets.json`, `keystore.properties`, `*.keystore`, `*.jks`,
     `*.p12`, `*.p8`, `*.key`, `*.pem`,
   - haseł, również w testach i komentarzach (należy używać jednoznacznych wartości testowych),
   - zrzutów rozmów, logów, zrzutów ekranu z rzeczywistymi danymi, nazw urządzeń, numerów
     telefonu, adresów e-mail (poza publicznym kontaktem w `SECURITY.md`) i danych osobowych,
   - lokalnych ścieżek (`C:\Users\...`, `/home/...`, nazw komputerów),
   - artefaktów budowania: `node_modules/`, `dist/`, `build/`, `*.apk`, `*.aab`, `.gradle/`,
     `apps/mobile/android/`, `docs/`.
4. Nie używać `git add -f` ani `git add .` bez uprzedniego sprawdzenia `.gitignore`. Katalogi
   `docs/`, `dist/`, `keystore/`, `node_modules/` i `apps/mobile/android/` pozostają lokalne.
5. Jeśli dostępne są narzędzia skanujące, uruchomić `gitleaks git .` oraz `gitleaks dir .`.
   Skan katalogu roboczego zgłasza lokalne pliki z hasłami, których nie wolno commitować; jest
   to oczekiwane, o ile pliki te pozostają w `.gitignore`.

### Sekret w historii gita

Usunięcie pliku w kolejnym commicie nie usuwa go z historii. Kolejność działań:

1. Unieważnić lub obrócić klucz u dostawcy.
2. Wyczyścić historię (`git filter-repo` lub BFG Repo-Cleaner) i wypchnąć zmiany z `--force`.
3. Zgłosić incydent zgodnie z [`SECURITY.md`](SECURITY.md).

## Zasady dla asystentów AI

Asystenci AI pracujący w repozytorium mają obowiązek przestrzegać zasad z [`AGENTS.md`](AGENTS.md).
Najważniejsze wymagania:

- **Nie edytować `.gitignore` bez wyraźnej zgody użytkownika.** Każda zmiana tego pliku wymaga
  świadomej decyzji człowieka — od niego zależy, co trafi do publicznego repozytorium.
- Nie używać `git add -f` ani w inny sposób nie omijać `.gitignore` bez wyraźnej zgody użytkownika.
- Nie commitować i nie pushować sekretów, keystore’ów, `docs/`, `dist/` ani danych osobowych.
- Przed commitem przedstawić użytkownikowi `git status` i `git diff --cached` do akceptacji.
- Nie zmieniać historii gita bez wyraźnej zgody użytkownika.
- Dokumentacja i komunikacja: ton rzeczowy i formalny, bez emoji, wykrzykników, żartów,
  kolokwializmów i zwrotów typowych dla AI; bez podpisów AI w kodzie, dokumentacji i commitach.

## Zakres projektu

EVE działa lokalnie na telefonie: zero serwerów EVE, zero kont, zero telemetrii. OpenCode jest
lokalnym backendem, a EVE klientem czatu.

- **System pluginów i EVE Fit (MVP 0.1) istnieją w kodzie** (`packages/plugin-sdk`,
  `packages/plugin-eve-fit`), ale nie były jeszcze zweryfikowane na urządzeniu — nie należy
  dodawać dokumentacji ani przykładów opisujących je jako w pełni przetestowaną funkcję.
- Nie należy dodawać zależności wymagających hostingu, konta użytkownika ani telemetrii.
- `packages/core` nie może importować `@opencode/client` ani zależeć od MCP
  (`pnpm check:mcp` weryfikuje tę zasadę).

## Środowisko

- Node 22+ (`engines` w `package.json`), pnpm w wersji z `packageManager`
  (`pnpm@12.31.0`), JDK 17, Android SDK (platforma 36).
- Zależności: `pnpm install`.

Przed PR-em należy uruchomić:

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

Podpis wydania wymaga lokalnego `keystore.properties` i keystore’a (szczegóły dla maintainera:
lokalny `docs/RELEASE-SIGNING.md`). Bez nich build zostanie podpisany kluczem debug i nie nadaje
się na wydanie. Keystore’a ani `keystore.properties` nie wolno commitować.

## Pull requesty

- Jeden PR = jedna logiczna zmiana; opis powinien wyjaśniać, co i dlaczego zmienia.
- Należy uzupełnić listę kontrolną w szablonie PR.
- Zmiany widoczne dla użytkownika należy dopisać do `CHANGELOG.md` (sekcja `Unreleased`).
- Zmiany w instalacji, budowaniu lub zachowaniu aplikacji należy odzwierciedlić w `README.md`.
- Testy jednostkowe znajdują się w `packages/*/test`. Testy integracyjne adaptera wymagają
  lokalnego silnika (`EVE_IT_URL`, `EVE_IT_PASSWORD`) i są domyślnie pomijane.

## Wydania (dla maintainera)

1. Podbić wersję w `package.json`, `apps/mobile/package.json`, `apps/mobile/app.json`
   (oraz `versionCode`) i dopisać wpis w `CHANGELOG.md`.
2. Utworzyć tag `vX.Y.Z` (SemVer, bez sufiksów) i wypchnąć go.
3. Utworzyć GitHub Release z tagiem `vX.Y.Z`, krótkim changelogiem i assetami:
   `EVE-<wersja>-arm64.apk` (podpisany kluczem wydania) oraz `EVE-<wersja>-brand.zip`.
4. Aktualizacje w aplikacji czytają najnowszy Release z GitHuba — nie należy nadpisywać wydanej
   wersji.

## Licencja

Wnosząc wkład, autor zgadza się na udostępnienie go na licencji MIT (patrz [`LICENSE`](LICENSE)).

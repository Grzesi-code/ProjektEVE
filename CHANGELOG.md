# Changelog

Wszystkie istotne zmiany w projekcie EVE. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/).

Wersjonowanie od `0.2.0`: **SemVer 2.0.0 (`X.Y.Z`)** — `MAJOR` zostaje `0` do 1.0, `MINOR`
(środkowa cyfra) to nowe funkcje / duży update i zeruje `PATCH`, a `PATCH` (ostatnia cyfra) to
poprawki błędów. Przykłady: `0.2.0` (nowe funkcje) → `0.2.1` (poprawka) → `0.3.0` (kolejny
duży update). Szczegóły w `docs/VERSIONING.md`.

## [0.5.0] - 2026-12-30

Historia czatów w panelu danych: rozmiar, liczba rozmów i wiadomości, eksport oraz usuwanie.

### Added
- **Historia czatów w panelu danych** (Dane → Historia czatów): rozmiar bazy, liczba rozmów
  (także przy pozycji na liście kategorii), łączna liczba wiadomości oraz lista rozmów z datą
  ostatniej zmiany i liczbą wiadomości. Lista plików bazy (`opencode*.db`, `-wal`, `-shm`) nadal
  jest widoczna pod listą rozmów.
- **Eksport wszystkich rozmów z panelu** — ten sam plik JSON co w Ustawieniach, zapisywany przez
  systemowe okno wyboru folderu (SAF); przycisk jest nieaktywny, gdy nie ma rozmów albo silnik
  jest zatrzymany.
- **Usuwanie pojedynczej rozmowy** z listy w panelu (z potwierdzeniem EVE); czyści jej pamięć
  krótkotrwałą i metadane, a „Usuń wszystkie rozmowy” nadal zwalnia też pliki bazy i restartuje silnik.
- **`@eve/core`**: moduł `export.ts` (budowa payloadu eksportu, nazwa pliku, polskie odmiany
  „rozmowa/rozmowy/rozmów” i „wiadomość/wiadomości”) + testy jednostkowe; wspólny helper
  `exportConversationsToJson` używany teraz przez Ustawienia i panel danych.

### Changed
- Wersja `0.5.0` (nowe funkcje; `versionCode` 5).

## [0.4.0] - 2026-12-30

Panel danych: ile EVE zajmuje na telefonie i co dokładnie trzyma — z podglądem plików i czyszczeniem.

### Added
- **Dane i pamięć urządzenia** (Ustawienia → Dane urządzenia → Dane i pamięć): łączny rozmiar EVE
  (dane w prywatnym katalogu aplikacji + APK + biblioteki natywne) oraz rozbicie na kategorie:
  historia czatów, cache, modele, silnik, logi silnika, klucze providerów, pamięć EVE i dane
  aplikacji (AsyncStorage/ustawienia).
- **Podgląd każdej kategorii**: lista plików z rozmiarami (do 40 największych), liczba plików i
  łączny rozmiar; dla kluczy — lista providerów bez pokazywania treści kluczy; dla pamięci —
  liczniki faktów/streszczeń i skrót do ekranu Pamięć i persona.
- **Czyszczenie z panelu**: cache (bez modeli), modele z cache, logi silnika, wszystkie rozmowy
  (razem z pamięcią krótkotrwałą, metadanymi i plikami bazy historii — silnik restartuje się przy
  tym, żeby SQLite faktycznie zwolnił miejsce), pojedyncze lub wszystkie klucze providerów.
  Silnik i dane aplikacji są tylko do podglądu (z wyjaśnieniem, gdzie bezpiecznie zwolnić miejsce).
- **`@eve/core`**: czysty moduł `storage.ts` (klasyfikacja ścieżek, agregacja kategorii, formatowanie
  rozmiarów po polsku) + 8 testów jednostkowych.
- **`@eve/runtime` / natywnie (Kotlin)**: `getStorageSnapshot`, `clearStorageCache`,
  `clearStorageModels`, `clearStorageLogs`, `clearStorageHistory` — skan prywatnych katalogów
  aplikacji, rozmiar APK i bibliotek natywnych, bezpieczne czyszczenie zgodne z klasyfikacją.

### Changed
- Wersja `0.4.0` (nowe funkcje; `versionCode` 4).
- Ustawienia: nowa sekcja DANE URZĄDZENIA z wejściem do panelu.

## [0.3.0] - 2026-12-30

Pamięć EVE (profil/persona, fakty długotrwałe, streszczenia rozmów) i własne dialogi w stylu Nothing OS.

### Added
- **Pamięć i persona** (Ustawienia → Pamięć i persona): profil użytkownika (jak się zwracać, „o mnie”,
  własna persona/instrukcje), pamięć długotrwała (fakty automatyczne i ręczne, przypinanie, usuwanie,
  czyszczenie), pamięć krótkotrwała (streszczenia rozmów z podglądem i usuwaniem) oraz podgląd plików
  `AGENTS.md` i `MEMORY.md`. Wszystko zapisane lokalnie w AsyncStorage; nic nie opuszcza telefonu.
- **Pliki pamięci**: natywny moduł runtime zapisuje `AGENTS.md` (persona i profil) oraz `MEMORY.md`
  (fakty i streszczenia) w `~/.config/opencode` silnika, atomowo i wyłącznie w prywatnym katalogu
  aplikacji. Wyłączenie pamięci usuwa pliki.
- **Pamięć w rozmowie**: adapter synchronizuje wpisy instrukcji sesji `eve.memory` i `eve.summary`
  (OpenCode instruction entries), więc profil, fakty i streszczenie trafiają do kontekstu modelu bez
  zaśmiecania historii czatu. Streszczenia i wyodrębnianie faktów działają w tle po zakończonej turze
  (z użyciem wybranego modelu), mają przełączniki w Ustawieniach i awaryjne streszczenie ekstrakcyjne,
  gdy wywołanie modelu się nie powiedzie. W menu rozmowy: „Streść teraz”, podgląd i czyszczenie streszczenia.
- **`@eve/core`**: czysty moduł `memory.ts` (normalizacja stanu, render `AGENTS.md`/`MEMORY.md`, okna
  streszczeń i ekstrakcji, parsowanie i scalanie faktów, prompt'y, fallback) + 20 testów jednostkowych.
- **`ConfirmDialog` / `ConfirmProvider`** (`@eve/ui` + aplikacja): własne dialogi potwierdzeń w stylu
  Nothing OS — czarna karta, okrągła ikona, pigułki, czerwony przycisk akcji destrukcyjnej.

### Changed
- Wersja `0.3.0` (nowe funkcje; `versionCode` 3).
- Usunięcie rozmowy lub wszystkich rozmów czyści powiązane z nimi streszczenia pamięci krótkotrwałej.
- Ekran ustawień: nowa sekcja PAMIĘĆ I PERSONA z liczbą faktów i streszczeń.

### Fixed
- Natywne okna `Alert` Androida (morsko-zielone przyciski i szare tło) zastąpione spójnym dialogiem EVE
  we wszystkich miejscach: usuwanie rozmów i kluczy, zatrzymanie silnika, czyszczenie pamięci oraz
  potwierdzenie eksportu.
- Model w czacie nie próbuje już samodzielnie edytować `AGENTS.md`/`MEMORY.md` (osobna zasada w personie
  i nagłówek pliku) — faktami i streszczeniami zarządza wyłącznie aplikacja EVE.
- Awaryjne streszczenie ekstrakcyjne nie duplikuje treści przy rozmowach średniej długości.

## [0.2.0] - 2026-12-30

Pierwsze wydanie bez `alpha`: silnik lokalny, czat, BYOK, gest cofania i poprawki z testów.

### Added
- Gest cofania w czacie: poziome przesunięcie palcem w obszarze rozmowy (w lewo lub w prawo)
  wraca do listy czatów, jak w iOS Messenger. Przełącznik „Gest cofania” w Ustawieniach →
  Wygląd i dostęp (domyślnie włączony).

### Fixed
- Przewijanie historii czatu: auto-przewijanie na dół działa tylko, gdy użytkownik jest przy
  dolnej krawędzi. Szybki fling w górę nie jest już ściągany z powrotem do najnowszej
  wiadomości przez zmianę rozmiaru treści; wysłanie własnej wiadomości włącza podążanie za
  odpowiedzią z powrotem.
- Kompozytor czatu i arkusze dolne (`Sheet`) unoszą się nad klawiaturą na Androidzie 16
  (edge-to-edge), korzystając z rzeczywistej wysokości IME zamiast `KeyboardAvoidingView`.
- Nagłówek czatu pokazuje zapisany model, zanim silnik zdąży odświeżyć listę modeli.
- `glob`/`grep`: ripgrep jest pakowany jako `libripgrep.so` w `nativeLibraryDir`, a silnik
  dostaje `OPENCODE_RIPGREP_PATH` (Android blokuje wykonywanie plików pobranych do katalogu
  danych aplikacji).

## [0.1.0-alpha.2] - 2026-12-30

Pierwsza działająca wersja: lokalny silnik OpenCode na telefonie + czat + klucze providerów.

### Added
- **Monorepo pnpm** (`apps/mobile`, `packages/core`, `packages/opencode-adapter`,
  `packages/runtime`, `packages/ui`), licencja MIT, `.gitignore` (m.in. `docs/` poza repo),
  skrypt `pnpm check:mcp` pilnujący niezależności rdzenia od MCP i braku hostingu EVE.
- **`@eve/core`** — typy domenowe (rozmowy, wiadomości, części: tekst / reasoning / narzędzie /
  obraz), czysty reducer czatu (`applyAdapterEvent`, optymistyczna wiadomość użytkownika,
  resync), pomocnicze funkcje listy rozmów, wyszukiwania, filtrów i modeli; testy jednostkowe.
- **`@eve/opencode-adapter`** — jedyne miejsce importujące `@opencode/client` 2.7.0:
  sesje, historia wiadomości, prompt (z załącznikami), stop (`session.interrupt`), zmiana
  modelu, modele i providerzy, klucze (`credential.*`), strumień SSE `/api/event`
  z automatycznym ponownym łączeniem i backoffem, mapowanie zdarzeń v2 (tekst, reasoning,
  narzędzia, błędy, `session.idle`) oraz resync po zakończeniu tury i po powrocie połączenia.
- **`@eve/runtime`** — moduł natywny Expo (Kotlin): usługa pierwszoplanowa
  `EveEngineService` (`specialUse`) uruchamiająca `libopencode.so serve --hostname 127.0.0.1`
  z losowym hasłem, danymi w prywatnym katalogu aplikacji, logiem bez hasła i akcją
  „Zatrzymaj” w powiadomieniu; wrapper TS start/stop/restart z próbami kolejnych portów
  (4097–4099) i sprawdzaniem `/api/info`.
- **`@eve/ui`** — design system w stylu Nothing OS: tokeny (czarne tło, biel, czerwień Nothing,
  pigułki, promienie, typografia Inter + JetBrains Mono), `AppText`, `CircleButton`, `Pill`,
  `Chip`, `Card`, `ListRow`, `Toggle`, `DotMatrix` / `TypingDots`, `Sheet`, `Screen` /
  `Header` / `EmptyState`, renderer markdown (nagłówki, listy, cytaty, kod inline i bloki
  z kopiowaniem), motyw skalujący czcionkę, haptyka.
- **Aplikacja `apps/mobile`** (Expo 58, React Native 0.88, Expo Router):
  - onboarding (powitanie, start silnika z live statusem, klucz providera lub pominięcie,
    wybór modelu, podsumowanie),
  - lista rozmów z wyszukiwaniem, filtrami, ulubionymi, zmianą nazwy i usuwaniem,
  - czat: streaming, zwijane „myślenie”, karty narzędzi, markdown, kopiowanie, ponawianie,
    stop, zmiana modelu, zdjęcia (aparat / galeria, do 4, base64), przełącznik web search,
    pasek ponownego łączenia, kompozytor z auto-wysokością,
  - ustawienia: silnik (restart / stop / PID), domyślny model, klucze providerów, odświeżanie
    modeli, eksport rozmów do JSON (SAF), usuwanie wszystkich rozmów, rozmiar czcionki,
    blokada biometryczna, informacje o aplikacji,
  - adapter aplikacji (`expo/fetch` jako strumieniowy transport SSE), zapis ustawień
    w AsyncStorage, motyw i splash.
- **Android** — `libopencode.so` (arm64-v8a, OpenCode 2.7.0) pakowany jako biblioteka natywna,
  `extractNativeLibs=true`, ruch cleartext tylko do `127.0.0.1`.

### Changed
- README opisuje stan `0.1.0-alpha.2`, strukturę repo i sposób budowania APK.
- Wersja pakietów: `0.1.0-alpha.2`.

### Verified
- Spike A na urządzeniu z Androidem 16 (arm64): binarka OpenCode 2.7.0 startuje bez roota
  i Linuksa, `/api/info` odpowiada 200 z Basic auth, prompt do `opencode/big-pickle`
  streamuje odpowiedź.
- Test integracyjny adaptera (vitest, przez `adb forward`) na żywym silniku: pełna tura
  rozmowy ze streamem i resync, zmiana nazwy, zapis i usunięcie klucza, usunięcie sesji.
- APK debug na telefonie z Androidem 16 (arm64): onboarding, start wbudowanego silnika na
  `127.0.0.1:4097` (z automatycznym przejściem na 4098, gdy port jest zajęty), rozmowa
  z „Eloooo” przez darmowy model (streaming, „myślenie”, tytuł rozmowy nadany przez silnik)
  oraz lista rozmów z poprawnym modelem i czasem.

### Known issues
- APK wydania jest podpisywany debugowym keystore (własny keystore i F-Droid — później).
- Głos, pamięć / instrukcje własne, projekty, generowanie obrazów i opcjonalne MCP — po 0.1.

## [0.1.0-alpha.1] — 2026-12-29

Pierwsze wydanie: plan i research, jeszcze bez kodu aplikacji.

### Added
- `README.md` — opis projektu, status, planowana struktura repo.
- `docs/ARCHITECTURE.md` — **OpenCode jako backend, wszystko lokalnie**: telefon (Android) →
  OpenCode na telefonie (`127.0.0.1` w osadzonym Linuksie) → model z kluczem użytkownika
  (BYOK / lokalny model) → odpowiedź; open source MIT, zero hostingu, zero kont, zero chmury;
  warstwy asystenta (czat, obrazy, web search, głos, pamięć, integracje telefonu), ryzyka, źródła.
- `docs/RESEARCH.md` — research: istniejące aplikacje (oficjalne OpenCode Mobile i klienci
  społecznościowi), możliwości OpenCode V2 (API, `@opencode/client`, `@opencode/sdk`, pairing,
  push, głos), hosting OpenCode w chmurze (§3.8), porównanie stacków, sposoby łączności
  z każdego miejsca, bezpieczeństwo, ryzyka i źródła.
- `docs/PLAN.md` — wizja (lokalny asystent AI na Androidzie, OpenCode jako backend, MIT),
  zakres 0.1 (in/out of scope), architektura
  (mobile + `services/cloud`), przepływy UX, ekrany, roadmapa `0.1.0-alpha.2` → `0.1.0`,
  testy, CI/CD, ryzyka, kierunki po 0.1.
- `docs/VERSIONING.md` — zasady wersjonowania SemVer z prerelease, kanały alpha/beta/stable,
  build numbers, proces wydawniczy.
- `docs/MCP-INDEPENDENCE.md` — zasada **niezależności od MCP** (nie zakaz): rdzeń działa
  w 100% bez MCP, MCP może istnieć jako opcjonalny dodatek (później, w osobnym module,
  za feature flagą), tabela funkcji, sposób egzekwowania (rozdział pakietów, check w CI,
  test „no-MCP”, przeglądy na koniec kamieni milowych).
- `CHANGELOG.md` — ten plik.

### Changed
- **Decyzja (30.12.2026): runtime = najpierw natywny build OpenCode pod Androida (Bionic, arm64,
  bez Linuksa) — droga A**; proot (B) tylko jako fallback. Kryteria A dopisane w
  `docs/ARCHITECTURE.md §2.1` (pełne `/api/*` + SSE, stabilny start, foreground service,
  start < ~5 s, rozsądny RAM/bateria).
- `docs/ARCHITECTURE.md §2.1`, `docs/PLAN.md`, `docs/RESEARCH.md §3.8`: runtime na Androidzie —
  **natywny build OpenCode/aarch64 (Bionic) bez Linuksa** jako rekomendacja (społecznościowe
  buildy: `bd-loser/opencode-bionic`, `DARKBOYJYOTI/termux-opencode`, `murafdev/opencode-termux`,
  `Astreele/opencode-android`), **minimalny rootfs w proot** jako fallback (wzorzec
  `opencode-mobile-next`). VM odrzucony jako overkill. Decyzja po spike'u `alpha.2`.
- **Ostateczny kierunek (29.12.2026):** EVE to **open source (MIT) codzienny asystent AI na
  Androidzie**, w którym **OpenCode jest lokalnym backendem na telefonie** (`opencode serve`
  na `127.0.0.1` w osadzonym środowisku Linux), a modele działają na kluczach użytkownika
  (BYOK) lub lokalnym modelu. **Zero hostingu, zero kont, zero chmury EVE, zero telemetrii.**
  Usunięto `docs/CLOUD.md` (EVE Cloud) i zastąpiono `docs/ARCHITECTURE.md`; przepisano
  `README.md`, `docs/PLAN.md`, `docs/RESEARCH.md`, `docs/MCP-INDEPENDENCE.md`,
  `docs/VERSIONING.md`. **Tylko Android** — iOS nie jest wspierany.
- Wcześniejsze notatki z tego samego dnia (EVE Cloud / Cloudflare Durable Object, potem
  warstwy „Projekt/workspace”, „Telefon jako pełny agent (Android)”, „parowanie z laptopem”)
  są **nieaktualne** — zastąpione kierunkiem lokalnym.
- `docs/RESEARCH.md §3.7`: audyt kodu oficjalnej aplikacji `anomalyco/opencode-mobile` —
  znaleziono realne użycie MCP (client-MCP WebSocket `/api/experimental/client-mcp`,
  MCP Apps, panel MCP w ustawieniach). EVE zachowuje niezależność: w 0.1 zero kodu MCP,
  później MCP tylko jako opcjonalny moduł.
- Polityka MCP przeformułowana z „zero MCP / zakaz” na **„niezależność od MCP”**:
  MCP może być, ale nigdy nie może być wymagany (`docs/PLAN.md`, `docs/RESEARCH.md §3.6`).
- *(historia tego samego dnia)* przejście przez kierunek „EVE Cloud” (odrzucony —
  użytkownik nie chce nic hostować) do kierunku finalnego: lokalny OpenCode na Androidzie.

[Unreleased]: https://github.com/Grzesi-code/ProjektEVE/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.5.0
[0.4.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.4.0
[0.3.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.3.0
[0.2.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.2.0
[0.1.0-alpha.2]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.2
[0.1.0-alpha.1]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.1

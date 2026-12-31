# Changelog

Wszystkie istotne zmiany w projekcie EVE. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/).

Wersjonowanie od `0.2.0`: **SemVer 2.0.0 (`X.Y.Z`)** — `MAJOR` zostaje `0` do 1.0, `MINOR`
(środkowa cyfra) to nowe funkcje / duży update i zeruje `PATCH`, a `PATCH` (ostatnia cyfra) to
poprawki błędów. Przykłady: `0.2.0` (nowe funkcje) → `0.2.1` (poprawka) → `0.3.0` (kolejny
duży update).

## [Unreleased]

### Changed
- **Repozytorium publiczne** — README, `CONTRIBUTING.md` i `SECURITY.md` opisują zasady
  bezpiecznej publikacji (wymóg dwukrotnej weryfikacji zmian przed commitem), a `.gitignore`
  obejmuje dodatkowe pliki lokalne i materiał do podpisu. Poprawiono linki i wymagania budowania
  w README.
- **`.gitignore`**: wyjątek `!.env.example`, konfiguracje push/Firebase (`google-services.json`,
  `GoogleService-Info.plist`), cache’e i pliki tymczasowe (`.turbo/`, `.eslintcache`, `.cache/`,
  `tmp/`, `*.orig`, `*.rej`, `.expo-shared/`) oraz zasada, że asystent AI nie edytuje tego pliku
  bez wyraźnej zgody użytkownika.
- **Dokumentacja i szablony**: usunięto emoji z tabeli funkcji w README oraz potoczny ton
  z README, SECURITY, CONTRIBUTING, szablonów zgłoszeń i NOTICES-OSM. Usunięto porównania do
  zewnętrznych asystentów z README, PRIVACY, CHANGELOG i komentarzy w kodzie; nazwy providerów
  pozostały wyłącznie tam, gdzie opisują rzeczywiste integracje BYOK.
- **Zasady dla asystentów AI**: dodano `AGENTS.md`, `CLAUDE.md` i
  `.github/copilot-instructions.md` — profesjonalny ton, brak emoji i zwrotów typowych dla AI,
  brak podpisów AI, zakaz edycji `.gitignore` i zmiany historii gita bez zgody użytkownika.
- **Porządki**: usunięto odwołania do niepublikowanych plików `docs/` z CHANGELOG i komentarzy
  w kodzie, poprawiono uszkodzone kodowanie opisu `packages/ui/package.json` oraz przykłady
  w `AGENTS.md`.

## [0.6.7] - 2026-12-31

Karty v2 (13 typów, bez limitów treści) + aktualizacje aplikacji z GitHuba jednym przyciskiem.

### Added
- **Katalog kart v2** — osiem nowych typów: `steps` (kroki), `timeline` (oś czasu z ikonami),
  `table` (porównanie), `checklist` (interaktywna lista do odhaczenia), `progress` (pasek
  postępu z celem i terminem), `link` (karta-link z domeną), `ranking` (lista z oceną/ceną),
  `score` (wynik meczu z LIVE). Rozbudowane: `weather` (`hourly`, `daily` obok siebie, wiatr,
  wilgotność, ciśnienie, wschód/zachód słońca, `alerts`), `stats` (`trend` ▲/▼, `sparkline`,
  `unit`), `note` (checklist, `pinned`, `expiresAt`), `file` (`pages`, `thumbnail`),
  `location` (`distance`, `openHours`, przycisk NAWIGUJ przy współrzędnych).
- **Wspólne pola każdej karty**: `source` (nazwa + klikalne https źródło w stopce), `updated`,
  `confidence` (badge przy niskiej/średniej), `details` (zwijana sekcja), `actions`
  (otwórz / kopiuj / nawiguj przez intent `geo:`), `fallback` (tekst zamiast uszkodzonej karty).
- **UX kart**: animacja wejścia + haptic (raz na unikalną kartę), kopiowanie wartości kafelka
 długim naciśnięciem, dostępność (etykiety ikon, role, stany checkboxów).
- **Aktualizacje w aplikacji**: Ustawienia → AKTUALIZACJE — przycisk sprawdza najnowszy Release
  na GitHubie, porównuje z wersją aplikacji, pobiera APK do cache z paskiem postępu i oddaje go
  instalatorowi Androida (okno „Zainstalować?" to bezpieczeństwo systemu — ciche sideloading nie
  istnieje). Na nowo: uprawnienie `REQUEST_INSTALL_PACKAGES` i `installApk` w module natywnym
  (podgląd przez FileProvider expo-file-system, segment `cached_expo_files`).
- **Zero limitów treści kart** — długie listy i teksty renderują się w całości. Zostaje tylko
  sanityzacja: usuwanie surowego HTML (razem z zawartością `script`/`style`), https-only linków
  i range'ów współrzędnych.

### Changed
- **AGENTS.md**: instrukcja katalogu v2 dla modeli (13 typów, pola wspólne, zasady używania).

## [0.6.6] - 2026-12-30

Bogate karty w czacie (karty odpowiedzi) + nowocześniejszy markdown + czytelniejszy panel załączników.

### Added
- **Protokół kart `eve-card`** — model może wpleść w odpowiedź blok JSON w ogrodzeniu
  ```` ```eve-card ```` , a EVE renderuje go jako **natywną kartę** (żadnego HTML-a ani WebView —
  wzorzec „prebuilt answer card”: model podaje kilka tokenów danych, wygląd należy do EVE).
  Katalog startowy: `weather` (temperatura, odczuwalna, min/maks, opady, ikona pogody, podsumowanie
  i timestamp), `file` (plik: nazwa, rozmiar, notka), `location`
  (miejsce: nazwa, współrzędne, notka), `stats` (rząd kafelków metryk z hintami i tonami
  ok/warn/accent) oraz `note` (dowolna karta tytuł+tekst z badge).
- **Instrukcja katalogu w AGENTS.md** — zasady używania kart (rozsądnie, bez wymyślonych danych,
  karta uzupełnia tekst) żyją w `packages/core/src/cards.ts`, obok parsera, więc nie mogą się rozjechać.
- **Odporność na byle jakiego modelu** — nieprawidłowy JSON renderuje się jako zwykły blok kodu;
  niedomknięta karta podczas streamingu pokazuje dyskretny skeleton „KARTA…”.
- **Testy protokołu** (`packages/core/test/cards.test.ts`): aliasy ikon, liczby jako stringi,
  out-of-range koordynaty, limit 6 kafelków, błeki JSON-a i obecnność instrukcji w AGENTS.md.

### Changed
- **Markdown**: tabele (nagłówek + wiersze z hairline'ami), listy zagnieżdżone
  (poziomy wcięć) i **listy zadań** z checkboxami (`- [ ]` / `- [x]`).
- **Panel załączników w czacie** — sekcje („Aparat i galeria”, „Pliki”, „Lokalizacja”), ikony w
  kontenerach, opisy każdej opcji (limity 600 MB / 50 MB widoczne od razu), podtytuł z licznikiem
  gotowych załączników i opcja „Usuń wszystkie (n)”, gdy lista nie jest pusta.

## [0.6.5] - 2026-12-30

Hotfix klucza NVIDIA NIM: błąd 401 przy każdej rozmowie z modelem NVIDIA.

### Fixed
- **NVIDIA NIM: 401 Unauthorized** — klucz zapisany w Ustawieniach trafiał do
  `search-keys.json`, ale `EveEngineService` przy starcie silnika przekazywał do procesu
  OpenCode tylko klucze wyszukiwarek (Exa, Firecrawl, Tavily, Perplexity, Parallel, TinyFish) —
  `NVIDIA_API_KEY` wypadło z listy zmiennych środowiskowych. Blok providera `nvidia` w
  `opencode.json` czekał na `{env:NVIDIA_API_KEY}`, którego nigdy nie było → pusty klucz →
  endpoint `integrate.api.nvidia.com` odrzucał każde zapytanie. Zmienna jest teraz na liście
  dozwolonych i trafia do silnika.

## [0.6.4] - 2026-12-30

Hotfix limitów: ZERO sztucznych barier przy załącznikach i plikach.

### Changed
- **Załączniki: maks. 30 na wiadomość** (było 4) — zdjęcia, pliki i lokalizacje liczone razem.
- **Plik: do 600 MB** (było 10 MB). Pliki powyżej 50 MB nie są więcej base64-kodowane do
  wiadomości (zabiłoby pamięć JS) — lecą do modelu jako **ścieżka pliku**
  (`source: {type:'uri'}`), a przed wysłaniem EVE **pyta o potwierdzenie** z łączną wagą
  („Pliki są bardzo duże … Wysłać mimo to?”).
- **Piny na mapie: do 2000** (było 200).
- **Historia rozmów: do 500 sesji** w panelu/eksportie (było 100).

## [0.6.3] - 2026-12-30

Pierwsze wydanie **podpisane kluczem release** (APK z GitHuba instaluje się normalnie, bez
klucza debug), arkusz marki w zasobach wydania i poprawki UI znalezione w testach na telefonie.

### Added
- **Podpisany release**: własny keystore (`keystore/eve-release.keystore`, PKCS12, RSA 4096,
  alias `eve-release`, ważność do 2056) + plugin `apps/mobile/plugins/withReleaseSigning.js`,
  który po `expo prebuild` wstrzykuje `signingConfigs.release` z `keystore.properties`
  (plik gitignored; gdy go brak — build zostaje na kluczu debug). Odcisk palca certyfikatu
  znajduje się w `SECURITY.md`; szczegóły konfiguracji podpisu pozostają w dokumentacji
  maintainera poza repozytorium.
- **Zasoby marki w wydaniu**: paczka `EVE-<wersja>-brand.zip` z plikami PNG/SVG z `brand/`
  (ikona, znak, monochrom, logo poziome/pionowe, baner, arkusz marki) — do wpisów, postów
  i motywów; README linkuje do grafiki zamiast hostingować zrzuty.
- **Profile GitHuba**: opis, tematy, szablony zgłoszeń (`bug_report.yml`, `feature_request.yml`)
  i szablon pull requesta; README z banerem, tabelą „co potrafi” i sekcją licencji.

### Fixed
- **Arkusze (Sheet) przycinały treść** — przy wysokości >82% ekranu przyciski na dole
  (np. „Zapisz i uruchom ponownie” w kluczu NVIDIA NIM) schodziły poza ekran i arkusz nie
  przewijał. `Sheet` dostał prop `scroll` (domyślnie `false`, żeby nie psuć arkusza z listą
  modeli); przewijanie włączono dla kluczy, wyszukiwania, NVIDIA NIM i podglądu plików pamięci.
- **Pusta lista modeli po starcie silnika** — katalog modeli buduje się kilka sekund po starcie;
  EVE ponawia pobranie (2 s / 6 s / 15 s / 40 s), żeby selektor nie zostawał przy „0 modeli”.
- **Pliki w załącznikach** — `base64` w `expo-document-picker` działa tylko na webie; na
  Androidzie plik jest odczytywany z kopii w cache (`expo-file-system`), a MIME doprecyzowywany
  po rozszerzeniu. Limit 10 MB raportuje pominięte pliki zamiast cichego zerwania.
- Nakładka „Ładuję mapę…” znika z drzewa dostępności po wczytaniu mapy.

### Changed
- Wersja `0.6.3` (`versionCode` 9); `0.6.0`–`0.6.2` były budowane lokalnie i nie trafiły
  do Releases — ta wersja jest pierwszą publiczną.

## [0.6.2] - 2026-12-30

Tryby w czacie (Sieć, Myślenie, Deep Research), pliki i lokalizacja w załącznikach, mapa z pinami,
provider NVIDIA NIM oraz komplet dokumentów prawnych i odświeżony README.

> Budowane lokalnie jako `0.6.0` i `0.6.1` (dwa APK na telefonie testowym) nie trafiły do
> Releases — pierwszą publiczną wersją tego zestawu funkcji jest `0.6.2`.

### Added
- **Tryby w czacie** — pigułki nad polem wiadomości, zapamiętywane osobno dla każdej rozmowy
  (`LocalConversationMeta`: `webSearch`, `thinking`, `deepResearch`):
  - **Sieć** — realnie podłączony do silnika OpenCode: instrukcja sesji włącza/wyłącza narzędzia
    `websearch`/`webfetch`, a wybrany dostawca jest zapisywany w `opencode.json` silnika
    (wcześniejszy przełącznik globusa nie był podłączony do niczego).
  - **Myślenie** — instrukcja głębokiego rozumowania przed odpowiedzią.
  - **Deep Research** — wieloetapowe wyszukiwanie, czytanie stron i raport ze źródłami;
    zawsze włącza Sieć. Kroki (wyszukiwania, pobrania stron) widać na żywo jako karty narzędzi.
- **Wyszukiwanie w sieci w Ustawieniach** — globalny przełącznik domyślny, wybór dostawcy
  (Exa domyślnie i bez klucza, Firecrawl, Tavily, Parallel, Perplexity, TinyFish) oraz opcjonalny
  klucz API zapisywany tylko na telefonie. Klucz trafia do lokalnego procesu OpenCode jako
  zmienna środowiskowa (`EXA_API_KEY`, `FIRECRAWL_API_KEY`, …); zmiana restartuje silnik.
- **Pliki w załącznikach** — „Dodaj plik” (systemowy wybór dokumentów, dowolny typ, do 10 MB,
  maks. 4 załączniki): obrazy trafiają jako zdjęcia, pozostałe pliki jako inline data z nazwą
  i rozmiarem; wiadomość użytkownika pokazuje chip pliku.
- **Lokalizacja w załącznikach** — „Moja lokalizacja” (GPS, uprawnienia lokalizacji w manifeście)
  oraz „Wybierz miejsce na mapie”; do modela trafia blok tekstowy ze współrzędnymi, opcjonalną
  nazwą i linkiem do OpenStreetMap.
- **Mapa i zapisane miejsca** (`/map`, wejście z czatu i z Ustawień → Miejsca) — monochromatyczna
  mapa OpenStreetMap (Leaflet w WebView, kafelki OSM, bez klucza API i bez serwerów EVE) w stylu
  Nothing: czarne tło, białe piny, czerwień Nothing dla wybranego punktu. Dodawanie pinów przez
  dotknięcie mapy (nazwa + notatka), usuwanie, „pokaż moją lokalizację”, tryb wyboru miejsca do
  rozmowy. Piny są przechowywane lokalnie (`eve.places.v1`).
- **`@eve/core`**: moduły `places.ts` (piny, walidacja, współrzędne, link OSM, blok lokalizacji),
  `modes.ts` (tryby czatu i instrukcje sesji), `mapHtml.ts` (bezpieczny HTML mapy + skrypty
  aktualizacji), `websearch.ts` (presety dostawców, konfiguracja silnika, zmienne kluczy),
  `nim.ts` + `engineConfig.ts` (provider NVIDIA NIM i jeden budowniczy `opencode.json`) + testy.
- **`@eve/opencode-adapter`**: `syncSessionInstructions` (dowolne wpisy instrukcji sesji, w tym
  tryby), `webSearchProviders`, `webSearch`; nie-obrazkowe załączniki jako części `file`.
- **`@eve/runtime`**: natywne `writeOpenCodeConfig` i `writeSearchKeys`; usługa silnika przekazuje
  klucze wyszukiwania z prywatnego pliku do środowiska procesu OpenCode.
- **NVIDIA NIM jako provider silnika** — Ustawienia → NVIDIA NIM: klucz `nvapi-…` zapisywany
  tylko na telefonie (zmienna środowiskowa `NVIDIA_API_KEY` procesu OpenCode) i blok providera
  `@ai-sdk/openai-compatible` z `baseURL: https://integrate.api.nvidia.com/v1` w `opencode.json`.
  Bez klucza provider nie jest konfigurowany, więc silnik nigdy nie startuje z pustym kluczem.
  W Ustawieniach widać listę modeli NIM i które z nich wczytał silnik.
- Zależności natywne: `react-native-webview`, `expo-location`, `expo-document-picker`.

- **Dokumenty prawne i „kruczki”**: `PRIVACY.md` (polityka prywatności: gdzie leżą dane, co
  opuszcza telefon, uprawnienia), `SECURITY.md` (zgłaszanie luk, model zabezpieczeń, podpis
  release), `NOTICES-OSM.md` (OpenStreetMap/ODbL, kafelki, Leaflet) oraz rozbudowany
  `THIRD_PARTY_NOTICES.md` (silnik, ripgrep, Leaflet, kafelki OSM, fonty Inter/JetBrains Mono).
  W Ustawieniach → O aplikacji linki do polityki prywatności i licencji prowadzą do repozytorium.

### Changed
- Wersja `0.6.2` (nowe funkcje; `versionCode` 8).
- README przepisyany pod minimalisticzny, konkretny profil na GitHubie: baner marki, tabela
  „co potrafi”, sekcje instalacji, prywatności, budowania, licencji i znaków towarowych.
- Komunikat o błędzie przy zatrzymanym strumieniu i ponawianie działają też dla załączników.
- Lista pinów: usuwanie pinezki wymaga potwierdzenia (dawniało się jednym dotknięciem).

### Fixed
- **Pliki w załącznikach nie docierały do modelu** — `base64` w `expo-document-picker` istnieje
  tylko na webie; na Androidzie plik jest teraz odczytywany z kopii w cache przez
  `expo-file-system` (`File.base64()`), a MIME doprecyzowywany po rozszerzeniu pliku.
- **Pusta lista modeli po starcie silnika** — katalog modeli buduje się kilka sekund po starcie,
  więc pierwszy `model.list` potrafił zwrócić 0 i selektor modeli zostawał przy „0 modeli”.
  EVE ponawia pobranie katalogu (2 s / 6 s / 15 s / 40 s), dopóki lista nie się wypełni.
- Nakładka „Ładuję mapę…” znika z drzewa dostępności po wczytaniu mapy (nie zaśmieca talkbacka).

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
- Dokumentacja architektury (lokalna) — **OpenCode jako backend, wszystko lokalnie**: telefon (Android) →
  OpenCode na telefonie (`127.0.0.1` w osadzonym Linuksie) → model z kluczem użytkownika
  (BYOK / lokalny model) → odpowiedź; open source MIT, zero hostingu, zero kont, zero chmury;
  warstwy asystenta (czat, obrazy, web search, głos, pamięć, integracje telefonu), ryzyka, źródła.
- Dokumentacja researchu (lokalna) — istniejące aplikacje (oficjalne OpenCode Mobile i klienci
  społecznościowi), możliwości OpenCode V2 (API, `@opencode/client`, `@opencode/sdk`, pairing,
  push, głos), hosting OpenCode w chmurze (§3.8), porównanie stacków, sposoby łączności
  z każdego miejsca, bezpieczeństwo, ryzyka i źródła.
- Dokumentacja planu (lokalna) — wizja (lokalny asystent AI na Androidzie, OpenCode jako backend, MIT),
  zakres 0.1 (in/out of scope), architektura
  (mobile + `services/cloud`), przepływy UX, ekrany, roadmapa `0.1.0-alpha.2` → `0.1.0`,
  testy, CI/CD, ryzyka, kierunki po 0.1.
- Dokumentacja wersjonowania (lokalna) — zasady SemVer z prerelease, kanały alpha/beta/stable,
  build numbers, proces wydawniczy.
- Dokumentacja zasad MCP (lokalna) — zasada **niezależności od MCP** (nie zakaz): rdzeń działa
  w 100% bez MCP, MCP może istnieć jako opcjonalny dodatek (później, w osobnym module,
  za feature flagą), tabela funkcji, sposób egzekwowania (rozdział pakietów, check w CI,
  test „no-MCP”, przeglądy na koniec kamieni milowych).
- `CHANGELOG.md` — ten plik.

### Changed
- **Decyzja (30.12.2026): runtime = najpierw natywny build OpenCode pod Androida (Bionic, arm64,
  bez Linuksa) — droga A**; proot (B) tylko jako fallback. Kryteria A dopisane w
  dokumentacji architektury (sekcja 2.1; pełne `/api/*` + SSE, stabilny start, foreground service,
  start < ~5 s, rozsądny RAM/bateria).
- Dokumentacja architektury (sekcja 2.1), planu i researchu (sekcja 3.8): runtime na Androidzie —
  **natywny build OpenCode/aarch64 (Bionic) bez Linuksa** jako rekomendacja (społecznościowe
  buildy: `bd-loser/opencode-bionic`, `DARKBOYJYOTI/termux-opencode`, `murafdev/opencode-termux`,
  `Astreele/opencode-android`), **minimalny rootfs w proot** jako fallback (wzorzec
  `opencode-mobile-next`). VM odrzucony jako overkill. Decyzja po spike'u `alpha.2`.
- **Ostateczny kierunek (29.12.2026):** EVE to **open source (MIT) codzienny asystent AI na
  Androidzie**, w którym **OpenCode jest lokalnym backendem na telefonie** (`opencode serve`
  na `127.0.0.1` w osadzonym środowisku Linux), a modele działają na kluczach użytkownika
  (BYOK) lub lokalnym modelu. **Zero hostingu, zero kont, zero chmury EVE, zero telemetrii.**
  Usunięto dokumentację EVE Cloud i zastąpiono ją dokumentacją architektury; zaktualizowano
  `README.md` oraz dokumentację wewnętrzną (plan, research, zasady MCP, wersjonowanie).
  **Tylko Android** — iOS nie jest wspierany.
- Wcześniejsze notatki z tego samego dnia (EVE Cloud / Cloudflare Durable Object, potem
  warstwy „Projekt/workspace”, „Telefon jako pełny agent (Android)”, „parowanie z laptopem”)
  są **nieaktualne** — zastąpione kierunkiem lokalnym.
- Research (sekcja 3.7): audyt kodu oficjalnej aplikacji `anomalyco/opencode-mobile` —
  znaleziono realne użycie MCP (client-MCP WebSocket `/api/experimental/client-mcp`,
  MCP Apps, panel MCP w ustawieniach). EVE zachowuje niezależność: w 0.1 zero kodu MCP,
  później MCP tylko jako opcjonalny moduł.
- Polityka MCP przeformułowana z „zero MCP / zakaz” na **„niezależność od MCP”**:
  MCP może być, ale nigdy nie może być wymagany (dokumentacja wewnętrzna: plan, research
  sekcja 3.6).
- *(historia tego samego dnia)* przejście przez kierunek „EVE Cloud” (odrzucony) do kierunku
  finalnego: lokalny OpenCode na Androidzie.

[Unreleased]: https://github.com/Grzesi-code/ProjektEVE/compare/v0.6.7...HEAD
[0.5.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.5.0
[0.4.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.4.0
[0.3.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.3.0
[0.2.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.2.0
[0.1.0-alpha.2]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.2
[0.1.0-alpha.1]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.1

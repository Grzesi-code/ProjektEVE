# Changelog

Wszystkie istotne zmiany w projekcie EVE. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/).

Wersjonowanie od `0.2.0`: **SemVer 2.0.0 (`X.Y.Z`)** — `MAJOR` zostaje `0` do 1.0, `MINOR`
(środkowa cyfra) to nowe funkcje / duży update i zeruje `PATCH`, a `PATCH` (ostatnia cyfra) to
poprawki błędów. Przykłady: `0.2.0` (nowe funkcje) → `0.2.1` (poprawka) → `0.3.0` (kolejny
duży update).

## [0.11.0] - 2027-01-02

### Added
- **Widżety i powiadomienia EVE (0.11.0)**: nowy widżet EVE Coach 4x2 z fokusem dnia,
  następnym działaniem, wodą oraz przyciskami „+250 ml” i „Zjedzone” (szybkie odhaczenie
  następnego posiłku z planu trenera bez otwierania aplikacji). Widżet EVE Fit pokazuje
  dodatkowo linię trenera (fokus i następne działanie) oraz przycisk otwarcia trenera.
  Powiadomienia trenera mają własny kanał, przyciski akcji (odłożenie o 15 minut, woda,
  zjedzenie zaplanowanego posiłku) i są przeliczane po akcji z widżetu. Dodano trwałe
  powiadomienie postępu dnia (kalorie, woda, następne działanie) aktualizowane razem z
  widżetami; akcje powiadomień i widżetów są kolejką drenażowaną przez wtyczkę.
- **Adaptacyjny Trener EVE (EVE Fit 0.4.0)**: sugestia korekty kalorii i makro na podstawie
  trendu masy z ostatnich 21 dni (wzorem MacroFactor), cotygodniowy przegląd (treningi,
  aktywność, seria treningowa, zmiana masy), seria kolejnych dni treningowych, adaptacja
  treningu do regeneracji z check-inu (niska energia lub brak czasu oznacza odpoczynek),
  inteligentne przypomnienia zależne od postępu dnia (brak zapisanych posiłków do 13:00)
  oraz przypomnienia z akcjami i typami (posiłek, trening, woda, podsumowanie).
- **Trener EVE (EVE Fit 0.4.0)**: integralny plan dnia sterowany przez lokalne AI zamiast
  osobnych, sztywnych planów i przypomnień. Model dostaje pełny kontekst (bilans dnia,
  zjedzone posiłki, woda, profil ciała, trend masy, historia treningów, biblioteka planów,
  katalog przepisów, ankiety i check-in energii/czasu/notatki) i wybiera posiłki na resztę
  dnia z porcjami 0.5-2.0, trening z biblioteki lub odpoczynek, cel nawodnienia oraz
  przypomnienia. Kalorie i makro liczone są lokalnie z przepisów; przy braku silnika AI
  plan powstaje deterministycznie offline. Plan dnia zapisuje się w SQLite, przechodzi na
  nowy dzień przy aktywacji, a jego przypomnienia i wiersze widżetu zastępują plan
  żywieniowy, dopóki jest aktywny. Widok „Trener EVE” w zakładce Fit pozwala uzupełnić
  check-in, przeliczyć plan, dodać posiłek do dziennika, zacząć trening i przełączyć
  przypomnienia; plan trafia też do kontekstu czatu Fit i widżetu EVE Fit.
- **Nawigacja gestami**: komponent `SwipeBackView` i hook `useSwipeBack` w `@eve/ui`
  (przesunięcie w prawo cofa ekran, gest od krawędzi reaguje wcześniej, prędkość lub
  odległość decydują o powrocie, anulowanie wraca sprężystością). Gest działa na ekranach
  czatu, mapy, pamięci, danych, wtyczek oraz na wewnętrznym stosie EVE Fit; systemowy
  przycisk/gest wstecz w Fit cofa stos widoków zamiast opuszczać zakładkę. Arkusze dolne
  (`Sheet`) można przeciągnąć w dół, aby zamknąć.

## [0.9.0] - 2027-01-02

Wydanie z planem żywieniowym, kalkulatorem ciała, konfiguratorem posiłku ze zdjęcia oraz
interaktywnymi widżetami EVE i EVE Fit. Przebudowa widżetów po testach emulatorowych:
układy `eve_widget.xml` i `eve_fit_widget.xml` używają wyłącznie klas dozwolonych
w `RemoteViews` (`FrameLayout` zamiast `View`/`Space`), dzięki czemu widżety renderują się
na ekranie głównym.

### Added
- **System pluginów** (`packages/plugin-sdk`) — kontrakt wtyczek EVE: manifest z uprawnieniami
  i wersją minimalną (`minCoreVersion`), publiczne API hosta (prywatna magazyn danych,
  lokalne powiadomienia, wywołania modeli przez lokalny silnik, katalog kart EVE, nawigacja)
  oraz cykl życia: instalacja za zgodą → aktywacja → dezaktywacja → deinstalacja z usunięciem
  danych wtyczki. Wtyczki ładują się leniwie (dynamiczny import) — wyłączona wtyczka nie jest
  ewaluowana i nie holduje żadnych zasobów. Zarządzanie: Ustawienia → Wtyczki (instalacja,
  włączanie, wyłączanie, usuwanie, podgląd uprawnień).
- **EVE Fit — pierwsza wtyczka (MVP 0.1)** (`packages/plugin-eve-fit`): dziennik posiłków
  (ręcznie lub ze zdjęcia), bilans kalorii i makroskładników z lokalnej bazy, plany treningowe
  z timerem przerw i historią oraz osobny czat „Fit". Zdjęcia posiłków są kasowane po
  rozpoznaniu, chyba że użytkownik je zachowa; kaloryczność liczy baza produktów (Open Food
  Facts, cache 7 dni, limit zapytań dzienny), a model podaje wyłącznie nazwy i gramatury.
  Wszystkie dane wtyczki zapisują się lokalnie (SQLite `eve-fit.db` w prywatnym katalogu
  aplikacji); deinstalacja usuwa je trwale.
- **Adapter OpenCode**: metoda `generateWithImage` — jednorazowe zapytanie wizyjne w sesji
  throwaway (usuwanej po odpowiedzi), używane przez wtyczki do rozpoznawania zdjęć; nie
  zanieczyszcza historii rozmów.
- **EVE Fit — plan żywieniowy**: ankieta z 10 pytaniami (cel, dieta, liczba posiłków, godziny,
  czas gotowania, budżet, trening, unikane produkty, słodycze, uwagi), 7-dniowy plan posiłków
  układany przez lokalny model na podstawie katalogu 27 przepisów z awaryjnym generatorem
  offline, zamiana posiłków, lista zakupów, podpowiedzi „co teraz zjeść” i dodawanie
  zaplanowanych posiłków do dziennika. Kalorie i makro liczone są lokalnie z bazy przepisów.
- **EVE Fit — konfigurator posiłku ze zdjęcia**: po wysłaniu zdjęcia do modelu od razu otwiera
  się czytelny konfigurator z podglądem zdjęcia i stanem analizy, a AI podaje nazwę dania,
  poziom pewności, krótkie pytanie doprecyzowujące przy niepewności, do trzech propozycji
  nazw każdego składnika oraz trzy warianty dania do wyboru jednym dotknięciem. Wybór opcji
  lub nazwy składnika uzupełnia listę i uruchamia dopasowanie produktów w bazie.
- **EVE Fit — kalkulator ciała i bilansu kalorycznego**: profil ciała (płeć, wiek, wzrost, masa,
  aktywność, cel) liczy BMI z kategorią WHO, prawidłowy zakres masy, BMR metodą
  Mifflin-St Jeor, TDEE, dzienny cel kaloryczny z korektą na redukcję lub budowę masy
  (z progiem bezpieczeństwa 1200/1500 kcal), proponowany podział makro i zapotrzebowanie na
  wodę. Zapis profilu aktualizuje cele dnia i dzisiejsze ważenie; historia ważenia pokazuje
  zmianę masy, a wyniki trafiają do kontekstu czatu Fit i ankiety planu żywieniowego.
- **Powiadomienia i widżety EVE Fit**: przypomnienia o zaplanowanych posiłkach 10 minut przed
  godziną posiłku (najbliższe 7 dni, odświeżane przy starcie i zmianie planu), dwa najbliższe
  posiłki w widżecie przypomnień (4x2) oraz osobny, rozbudowany widżet **EVE Fit — dziennik
  dnia** (4x3): kalorie z paskiem postępu, makro, woda, masa, następny posiłek i przyciski
  szybkiego działania. Przycisk `+250 ml` działa bez otwierania aplikacji - od razu zwiększa
  licznik na widżecie i kolejkuje akcję, którą wtyczka zapisuje przy najbliższym uruchomieniu
  lub powrocie do ekranu Fit. W aplikacji dodano licznik wody z przyciskiem `+250 ml`.
- **System pluginów - widżet**: nowe uprawnienie `widget`, metody `host.widget.setRows()`,
  `host.widget.setDashboard()` i `host.widget.takeActions()`; host scala wiersze wtyczek
  z przypomnieniami (maksymalnie 3 wiersze), przekazuje rozbudowany widżet EVE Fit oraz
  obsługuje opcjonalny podtytuł widżetu (`subtitle`).

### Changed
- **Widżet EVE**: nagłówek może być nadpisany tekstem z `subtitle` (natywny `EveWidget.kt`
  i układ `eve_widget.xml`); zmiany przypomnień wtyczek i samego widżetu są kolejkowane, aby
  równoległe aktualizacje nie nadpisywały trwałych wkładów wtyczek.
- **Synchronizacja instrukcji sesji** (`syncSessionInstructions`): dotyka wyłącznie kluczy
  podanych w wywołaniu — wcześniejsze zachowanie kasowało też klucze innych autorów (np.
  instrukcje wtyczek) przy każdej synchronizacji pamięci czatu.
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
  w `AGENTS.md`. Zgłoszenia bezpieczeństwa przyjmowane są wyłącznie przez GitHub Security
  Advisories (usunięto adres e-mail z `SECURITY.md`), a historyczny wpis `0.1.0-alpha.1`
  skrócono do faktów o projekcie.

## [0.8.4] - 2027-01-02

Wydanie po testach emulatorowych wydania 0.8.3. Naprawy dopasowania produktów w EVE Fit,
stabilności przewijania czatu oraz numeru wersji aplikacji na wydaniu 0.8.3 (tag `v0.8.3`
zawierał `app.json` z wersją 0.8.2).

### Fixed
- **Numer wersji aplikacji**: `app.json`/`versionCode` zaktualizowane do `0.8.4`/`19`
  (wydanie 0.8.3 miało w `app.json` wersję 0.8.2).
- **EVE Fit — dopasowanie produktów do zapytania**: punktacja zamieniona na symetryczne
  pokrycie tokenów (F1-podobne) z karą za dodatkowe tokeny produktu; kara dla krótkich
  zapytań dopasowujących produkty z sufiksem zmieniającym kategorię („masło” ≠ „masło
  orzechowe”, „ser” ≠ „ser topiony”). Wymagane progi: 0.7 (1 token), 0.65 (2 tokeny),
  0.5 (3+ tokeny); `MATCH_THRESHOLD` podniesiony z 0.55 do 0.6.
- **EVE Fit — produkty lokalne**: rozszerzono wbudowaną bazę produktów (jaja, nabiał,
  pieczywo, ryż, makaron, kasze, płatki, mięso, ryby, warzywa, owoce, tłuszcze, orzechy,
  inne) oraz mapę aliasów („jajecznica”, „ser żółty”, „chleb tostowy” itd.) dla zapytań,
  których baza Open Food Facts nie obsługuje niezawodnie.
- **Czat — przewijanie**: auto-przewijanie tylko przy faktycznym dociśnięciu do dna
  (próg 24 px) i poza przeciąganiem/rozpędem; `scrollEventThrottle` 16; przełączanie
  stanów `userScrollingRef`/`momentumScrollingRef`; gest swipe-back wymaga `dx > 24 px`
  i `dx > 2.5 * dy`.

### Changed
- **EVE Fit** — plugin podniesiony do wersji `0.1.4` (`package.json`, manifest).
- Dodano test spójności wersji `package.json` = manifest pluginu.

## [0.7.0] - 2026-12-31

Wydanie poprawkowe po testach emulatorowych wydania 0.6.9: onboarding, start silnika na
wolnych urządzeniach i status połączenia z internetem.

### Fixed
- **Onboarding — ponowienie startu silnika**: przycisk główny „Spróbuj ponownie” był
  nieaktywny, gdy silnik nie wystartował (jedyną drogą był mały przycisk odświeżania). Teraz
  przycisk główny uruchamia silnik ponownie, a jego etykieta zależy od stanu („Uruchom
  silnik”, „Uruchamiam silnik…”, „Dalej”).
- **Onboarding — pominięcie klucza**: puste pole klucza nie kończy się już błędem. Krok
  można pominąć przyciskiem głównym „Dalej bez klucza” albo linkiem „Pomiń — wybiorę model
  bez klucza”, zgodnie z informacją o darmowym modelu Big Pickle.
- **Onboarding — pusta lista modeli**: karta zamiast odsyłać do kroku „Klucz” informuje, że
  katalog modeli jeszcze się ładuje, i udostępnia przycisk „Odśwież listę modeli”.
- **Katalog modeli po starcie silnika**: ponowienia pobrania listy modeli są uzbrajane przed
  pierwszym zapytaniem do silnika (nie po jego zakończeniu) i obejmują też próbę po 90 s, więc
  wolny pierwszy start nie zostawia wyboru modelu z pustą listą.
- **Start silnika na wolnych urządzeniach**: limit oczekiwania zwiększono z 40 s do 120 s,
  a silnik będący w trakcie uruchamiania jest doczekiwany zamiast zatrzymywanego i
  uruchamianego od nowa w pętli. Jeśli `/api/info` zacznie odpowiadać po przekroczeniu czasu,
  aplikacja przechodzi do stanu działającego silnika zamiast pokazywać błąd.
- **Status połączenia z internetem**: dodano uprawnienie `ACCESS_NETWORK_STATE` do
  manifestu i konfiguracji Expo. Bez niego odczyt `ConnectivityManager` kończył się błędem
  i wiersz w Ustawieniach zawsze pokazywał „brak połączenia”.

## [0.6.9] - 2026-12-31

Ergonomia czatu i poprawki: wklejanie ze schowka (tekst i zdjęcia), zaznaczanie tekstu
wiadomości, uspokojone przewijanie długich rozmów.

### Added
- **Wklejanie ze schowka**: przycisk wklejania przy „+" kompozyora, gdy schowek ma treść —
  tekst trafia do pola wiadomości, obraz (np. zrzut ekranu skopiowany w galerii) jako załącznik.
  Obrazki odczytuje moduł natywny (`ClipboardManager`, do 25 MB, format z magic bytes);
  Android 10+ wymaga fokusu aplikacji — schowek odświeża się przy fokusie pola i po wejściu
  na ekran.
- **Przycisk „przewiń do najnowszych"**: pojawia się po odsunięciu listy o ponad ~320 px
  (jak strzałka w ChatGPT), przywraca auto-śledzenie i dowija do najnowszej wiadomości.

### Fixed
- **Zaznaczanie tekstu**: akapity, nagłówki, listy i cytaty odpowiedzi oraz ciała kart —
  długie naciśnięcie zaznacza fragment i uruchamia systemowe menu kopiowania (wcześniej
  kopiowano wyłącznie całe wartości kafelków i przyciskami „KOPIUJ").
- **Stabilne przewijanie długich rozmów**: zlapanie serii wywołań `scrollToEnd` (streaming
  generował kilka wywołań na klatkę — stąd „palpitacje" i skoki na długich historiach),
  usunięcie wyzwalacza `onLayout`, `scrollEventThrottle` 16 → 64, okienkowanie listy
  (`windowSize` 11, `initialNumToRender` 12, `maxToRenderPerBatch` 10), próg auto-śledzenia
  72 → 100 px.
- **Błędy kompilacji modułu `eve-runtime`** z commita 0.6.8 (`currentActivity` zamiast
  nieistniejącego `reactActivity`; znullable `JSONArray` w `EveWidget`) — naprawione w tej
  wersji; tag `v0.6.8` pozostaje kamieniem milowym źródeł, pierwszy APK z powiadomieniami
  i widżetami to niniejsze wydanie.

## [0.6.8] - 2026-12-31

Lokalne powiadomienia (przypomnienia zadań i aktualizacje aplikacji), widżet ekranu główny
oraz status połączenia z internetem.

### Added
- **System powiadomień lokalnych** (`EveNotifier` w module `eve-runtime`): kategorie jako
  kanały systemowe (`reminder`, `update`, zarezerwowane `chat` i `engine`), zero push relay,
  zero serwerów EVE. Przypomnienia planowane przez `AlarmManager` (alarmy dokładne z
  fallbackiem na niedokładne, gdy użytkownik nie przyznał `SCHEDULE_EXACT_ALARM`) i
  odnawiane po restarcie telefonu (`RECEIVE_BOOT_COMPLETED` + lustro pending w
  SharedPreferences). Dotknięcie powiadomienia otwiera rozmowę (`eve://chat/{id}`).
- **Przypomnienia zadań z czatu**: model może w odpowiedzi umieścić kartę
  `eve-card` typu `reminder` (instrukcja w AGENTS.md); po zakończeniu odpowiedzi EVE zapisuje
  przypomnienie lokalnie (AsyncStorage jest źródłem prawdy, w tym historia minionych) i
  planuje powiadomienie. Deduplikacja po wiadomości źródłowej oraz po parze (tytuł, czas).
  Karta renderuje zaplanowany termin i informację o działaniu także po restarcie.
- **Powiadomienia o aktualizacjach**: opcjonalne sprawdzanie GitHub Releases przy starcie
  aplikacji (jedno zapytanie HTTPS do api.github.com, bez danych osobowych); nowsza wersja
  kończy się lokalnym powiadomieniem przekierowującym do ustawień. Przełączniki per kategoria
  w Ustawieniach → POWIADOMIENIA.
- **Widżet ekranu główny (2×2)**: do trzech nadchodzących przypomnień (godzina + tytuł,
  dotknięcie otwiera rozmowę) oraz przycisk „Otwórz EVE". Payload (sformatowany w warstwie JS)
  jest zapisywany w preferencjach, więc widżet odtwarza się po restarcie i przy zmianie
  rozmiaru bez udziału aplikacji.
- **Status połączenia z internetem**: Ustawienia → SIEĆ — typ połączenia (Wi-Fi, sieć
  komórkowa, Ethernet, VPN) oraz walidacja dostępu do internetu
  (`NET_CAPABILITY_VALIDATED`, wykrywanie portali captive) z ConnectivityManager, odświeżany
  co 15 s; nie generuje testowego ruchu.
- **Zgoda na powiadomienia**: wiersz „Zgoda systemowa" z przyciskiem „Włącz"
  (POST_NOTIFICATIONS na Androidzie 13+); prośba pojawia się także przy pierwszym
  planowanym przypomnieniu.

### Changed
- Ustawienia: nowe sekcje „SIEĆ" i „POWIADOMIENIA" (przełącznik główny, kategorie, lista
  zaplanowanych przypomnień z usuwaniem).
- AGENTS.md: katalog kart zawiera `reminder` oraz zasadę używania (tylko na wprost poproszone
  przypomnienie; brak terminu — najpierw dopytać).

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

Pierwsze wydanie: koncepcja i dokumentacja projektu, jeszcze bez kodu aplikacji.

### Added
- `README.md` — opis projektu, status i planowana struktura repozytorium.
- Dokumentacja projektowa (lokalna): architektura, research istniejących klientów OpenCode,
  plan zakresu 0.1, zasady wersjonowania SemVer oraz zasada niezależności od MCP.
- `CHANGELOG.md` — ten plik.

### Changed
- Ustalono kierunek projektu: **open source (MIT) lokalny asystent AI na Androidzie**,
  w którym OpenCode działa jako backend na telefonie (`127.0.0.1`), a modele są wywoływane
  z kluczem użytkownika (BYOK) lub lokalnie. Zero hostingu, kont, chmury EVE i telemetrii.
  Tylko Android — iOS nie jest wspierany.
- Docelowy runtime: natywny build OpenCode pod Androida (Bionic, arm64) jako wariant
  podstawowy, minimalny rootfs w proot jako rozwiązanie zapasowe.
- Zasada niezależności od MCP: rdzeń działa w pełni bez MCP, a MCP może istnieć wyłącznie
  jako opcjonalny dodatek w osobnym module.

[Unreleased]: https://github.com/Grzesi-code/ProjektEVE/compare/v0.6.7...HEAD
[0.5.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.5.0
[0.4.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.4.0
[0.3.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.3.0
[0.2.0]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.2.0
[0.1.0-alpha.2]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.2
[0.1.0-alpha.1]: https://github.com/Grzesi-code/ProjektEVE/releases/tag/v0.1.0-alpha.1

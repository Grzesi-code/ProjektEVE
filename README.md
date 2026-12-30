# EVE

**Status: `0.5.0` — silnik lokalny + czat + BYOK + pamięć i persona + panel danych z historią czatów**

EVE to **otwartoźródłowa (MIT) aplikacja-asystent AI na telefon** — działa jak ChatGPT /
Gemini, ale zamiast serwerów OpenAI rozmawia z **Twoim własnym OpenCode**, który działa
**lokalnie na telefonie**:

```text
Telefon (EVE) → OpenCode na telefonie (127.0.0.1) → model (Twój klucz providera albo model lokalny) → odpowiedź
```

Pytasz o cokolwiek: wyjaśnienia, pisanie tekstów, tłumaczenia, planowanie, pomysły,
analiza zdjęć. Bez konta, bez chmury EVE, bez subskrypcji, bez telemetrii, bez parowania
z laptopem.

> **To NIE jest aplikacja do programowania.** Bez terminala, gita, repozytoriów, edytora
> kodu, diffów. To codzienny asystent — nie IDE.

## Zasady

- **Zero hostingu po stronie EVE.** Nie ma serwerów EVE, kont, subskrypcji IAP, telemetrii.
- **Wszystko lokalnie na telefonie.** Rozmowy, historia, klucze providerów i silnik (OpenCode)
  siedzą w prywatnym katalogu aplikacji. Na zewnątrz wychodzą tylko zapytania do wybranego
  przez Ciebie providera modelu (albo nic, jeśli używasz modelu lokalnego).
- **OpenCode = backend.** Ta sama rola, jaką serwery OpenAI pełnią dla aplikacji ChatGPT.
- **Tylko Android.** iOS nie jest wspierany.
- **MIT.** Kod, buildy, APK — na GitHubie; bez „open core”.

## Co działa w `0.5.0`

- **Wbudowany silnik** — OpenCode 2.7.0 (natywna binarka aarch64, Bionic, bez Linuksa)
  uruchamiany jako usługa pierwszoplanowa Androida i nasłuchujący wyłącznie na `127.0.0.1`
  z losowym hasłem na start. Bez roota, bez Termuxa.
- **Onboarding** — ekran powitalny, start silnika, klucz providera (opcjonalny), wybór modelu.
  Darmowy model **Big Pickle** (OpenCode Zen) działa od razu, bez żadnego klucza.
- **Rozmowy** — lista z wyszukiwaniem i filtrami (Wszystkie / Ulubione / Dzisiaj),
  ulubione, zmiana nazwy, usuwanie, nowa rozmowa.
- **Czat** — streaming na żywo (tekst, „myślenie”, użyte narzędzia), markdown z blokami kodu
  i kopiowaniem, zatrzymywanie generowania, ponawianie, zmiana modelu, zdjęcia z aparatu
  lub galerii, przełącznik wyszukiwania w sieci.
- **Klucze providerów (BYOK)** — OpenAI, Anthropic, Google, OpenRouter, OpenCode Zen;
  zapisywane tylko w lokalnym silniku, nigdy nie logowane.
- **Pamięć i persona** — profil użytkownika (imię, „o mnie”, własna persona), pamięć długotrwała
  (fakty automatyczne i ręczne, przypinanie, usuwanie) oraz pamięć krótkotrwała (automatyczne
  streszczenia długich rozmów, „Streść teraz” w menu czatu). EVE generuje `AGENTS.md` i `MEMORY.md`
  w prywatnym katalogu silnika i wstrzykuje pamięć do kontekstu każdej rozmowy. Wszystko lokalnie,
  z przełącznikami w Ustawieniach → Pamięć i persona.
- **Panel danych** (Ustawienia → Dane urządzenia → Dane i pamięć) — ile EVE zajmuje na telefonie:
  łącznie z APK i bibliotekami natywnymi oraz rozbicie na historię czatów, cache, modele, silnik,
  logi, klucze providerów, pamięć EVE i dane aplikacji. Każda kategoria ma podgląd plików
  z rozmiarami i bezpieczne czyszczenie (cache, modele, logi, rozmowy, klucze).
- **Historia czatów w panelu** — rozmiar bazy, liczba rozmów i wiadomości, lista rozmów z datą
  i liczbą wiadomości, eksport wszystkich rozmów do JSON oraz usuwanie pojedynczych rozmów lub
  całej historii (z odzyskaniem miejsca bazy).
- **Ustawienia** — status silnika (restart / stop), domyślny model, klucze, odświeżanie listy
  modeli, eksport rozmów do JSON, usuwanie wszystkich rozmów, pamięć i persona, dane urządzenia,
  rozmiar czcionki, blokada biometryczna, informacje o aplikacji.
- **Wygląd** — styl Nothing OS: czarne tło, białe pismo, czerwień Nothing jako akcent,
  pigułki, okrągłe przyciski, matryce kropek, Inter + JetBrains Mono. Dialogi potwierdzeń
  (usuwanie, zatrzymanie silnika, czyszczenie pamięci) to własne karty EVE zamiast natywnego
  `Alert` Androida.

## Czego jeszcze nie ma (plan na kolejne wersje)

- głos (dyktowanie i czytanie odpowiedzi),
- projekty, generowanie obrazów,
- integracje z telefonem, opcjonalne MCP (rdzeń nigdy go nie wymaga),
- podpisany keystore wydania i publikacja w F-Droid.

## Struktura repo

```text
Projekt EVE/
├─ LICENSE                 # MIT
├─ README.md
├─ CHANGELOG.md
├─ apps/
│  └─ mobile/              # aplikacja Expo / React Native (tylko Android, Expo Router)
├─ packages/
│  ├─ core/                # domena: rozmowy, wiadomości, modele, reducer czatu (czysty TS)
│  ├─ opencode-adapter/    # JEDYNE miejsce importujące @opencode/client (REST + SSE)
│  ├─ runtime/             # moduł natywny Expo (Kotlin): usługa silnika + wrapper TS
│  └─ ui/                  # design system EVE (tokeny, komponenty, markdown)
└─ scripts/                # check-mcp-independence.mjs (ochrona rdzenia przed MCP)
```

## Stack

- Expo 58 / React Native 0.88 / React 19 / TypeScript, monorepo pnpm.
- `@opencode/client` 2.7.0 (tylko klient promise — REST + SSE `/api/event`).
- Gest cofania w czacie: przesunięcie palcem w poprzek rozmowy wraca do listy czatów
  (przełącznik w Ustawieniach → Wygląd i dostęp).
- OpenCode 2.7.0 jako binarka `libopencode.so` (arm64-v8a) w APK; silnik startuje jako
  `FOREGROUND_SERVICE_TYPE_SPECIAL_USE` i zatrzymuje się razem z aplikacją.
- Bez NDK, bez Linuksa, bez proot w tej wersji.

## Budowanie z kodu

Wymagania: Node 20+, pnpm, JDK 17, Android SDK (platforma 36, build-tools 36).

```bash
pnpm install

# 1. Binarka OpenCode dla Androida (arm64, Bionic) — nie jest w repo.
#    Umieść ją jako:
#    packages/runtime/eve-runtime/android/src/main/jniLibs/arm64-v8a/libopencode.so

# 1b. ripgrep 16.0.0 dla Androida (arm64) - nie jest w repo, bo (*.so) jest ignorowane.
#     Silnik nie moze go odpalic z katalogu danych aplikacji (W^X), wiec runtime ustawia
#     OPENCODE_RIPGREP_PATH na nativeLibraryDir/libripgrep.so.
#     Plik: .../jniLibs/arm64-v8a/libripgrep.so
#     (mozna go wziac z cache OpenCode po pierwszym uruchomieniu:
#      home/.cache/opencode/bin/ripgrep/16.0.0-*/rg)

# 2. Wygeneruj projekt natywny i zbuduj APK
cd apps/mobile
pnpm prebuild
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# APK: apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

Zmienne środowiskowe: `ANDROID_HOME`, `JAVA_HOME`, opcjonalnie `GRADLE_USER_HOME`.

### Testy i sprawdzenia

```bash
pnpm check:mcp    # rdzeń bez MCP, tylko adapter importuje @opencode/client, zero hostingu EVE
pnpm test         # testy jednostkowe (core, adapter, runtime)
pnpm typecheck    # TypeScript we wszystkich pakietach
```

Test integracyjny adaptera z żywym silnikiem jest pomijany, chyba że ustawisz
`EVE_IT_URL` i `EVE_IT_PASSWORD` (np. `adb forward tcp:14097 tcp:4097`).

## Licencja

**MIT** — patrz [`LICENSE`](LICENSE). Copyright (c) 2026 Grzesi-code.

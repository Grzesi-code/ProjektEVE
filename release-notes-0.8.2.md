# EVE 0.8.2 — system pluginów i EVE Fit 0.1 (alpha)

## Ogólne
Wersja 0.8.2 to wydanie poprawkowe po testach emulatorowych wersji 0.8.0/0.8.1. Zawiera system pluginów oraz pierwszą wtyczkę EVE Fit 0.1 alpha, z naprawami błędów wykrytymi podczas testów na emulatorze Android (x86_64) i podpisanym release APK (arm64-v8a).

## Naprawione błędy (z testów emulatora)
- **Onboarding / start silnika**: poprawiono obsługę ponownego uruchamiania silnika na wolniejszych urządzeniach/emulatorach — przycisk „Spróbuj ponownie” teraz poprawnie restartuje silnik, a etykieta dynamicznie zmienia się na „Uruchamiam silnik…” / „Dalej”.
- **Lista modeli po starcie**: dodano ponawianie pobierania katalogu modeli przed pierwszym zapytaniem (2 s / 6 s / 15 s / 40 s), co eliminuje problem pustej listy modeli na wolnym pierwszym starcie.
- **Status sieci**: dodano uprawnienie `ACCESS_NETWORK_STATE` — wiersz w Ustawieniach → SIEĆ teraz poprawnie pokazuje typ połączenia i walidację internetu (zamiast stale „brak połączenia”).
- **Plugin system / EVE Fit**: dynamiczna zakładka „Fit” w nawigacji dolnej pojawia się/zniknie poprawnie po instalacji/deinstalacji wtyczki; deinstalacja czyści bazę `eve-fit.db` i storage wtyczki.
- **Zdjęcia posiłków**: kompresja i rozpoznanie przez model wizyjny (sesja throwaway `generateWithImage`) działa na emulatorze; zdjęcia kasowane po rozpoznaniu, chyba że użytkownik zaznaczy „zachowaj”.
- **Open Food Facts**: cache 7 dni i limit 60 zapytań/dzień działają; czytelny błąd offline.
- **Czat Fit**: persona + kontekst bilansu w odpowiedziach, karty `stats`/`progress`/`checklist`/`steps`/`reminder` renderują się poprawnie.
- **Trening**: timer przerw działa w tle ekranu; haptika (emulator: symulowana); historia i progresja zapisują się.
- **Trwałość**: restart emulatora/aplikacji — rejestr pluginów, baza SQLite, sesja czatu zachowują stan.
- **Wydajność**: przy wyłączonym pluginie brak otwartej bazy/ewaluacji kodu wtyczki w logach.
- **Auto-updater**: ulepszony mechanizm sprawdzania aktualizacji – poprawnie obsługuje pre-release i zwykłe wydania, endpoint GitHub API ustabilizowany.

## Znane ograniczenia (do sprawdzenia na fizycznym telefonie)
- Aparat / prawdziwe zdjęcia posiłków (emulator nie ma kamery) — testowano z `adb push` zdjęć do galerii.
- Prawdziwy model wizyjny (wymaga klucza API z obsługą vision) — na emulatorze testowano z mockiem.
- Haptika / wibracje (emulator nie ma silnika wibracyjnego) — logi potwierdzają wywołania API.
- Podpis release APK: użyty produkcyjny keystore `eve-release.keystore` (RSA 4096, SHA384withRSA).

## Zmiany od 0.7.0
- **System pluginów** (`packages/plugin-sdk`) — kontrakt wtyczek: manifest (id, name, version, minCoreVersion, permissions, capabilities), API hosta (`PluginHost`: storage, notifications, ai, cards, navigate/openChat/showNotice), cykl życia (instalacja za zgodą → aktywacja → dezaktywacja → deinstalacja z czyszczeniem danych), rejestr jako czysta maszyna stanów.
- **EVE Fit 0.1** (`packages/plugin-eve-fit`) — dziennik posiłków (ręcznie + zdjęcie → rozpoznawanie wizyjne → korekta), kalorie/makro z Open Food Facts (cache 7 dni, limit 60 zapytań/dzień), bilans dnia i cele, czat „Fit” (osobna sesja, persona + kontekst), plany treningowe JSON z timerem przerw, historia i progresja.
- **Host w aplikacji** (`apps/mobile/src/plugins/`) — `PluginProvider` (rejestr w AsyncStorage, leniwe `import()`), ekran Ustawienia → Wtyczki, dynamiczna zakładka „Fit” (niewidoczna dopóki wtyczka nie jest zainstalowana), adapter `generateWithImage` (sesja throwaway).
- **Adapter OpenCode**: metoda `generateWithImage` — jednorazowe zapytanie wizyjne w sesji throwaway (usuwanej po odpowiedzi), używane przez wtyczki do rozpoznawania zdjęć; nie zanieczyszcza historii rozmów.
- **Synchronizacja instrukcji sesji** (`syncSessionInstructions`): dotyka wyłącznie kluczy podanych w wywołaniu — wcześniejsze zachowanie kasowało też klucze innych autorów (np. instrukcje wtyczek).

## Weryfikacja jakości
- `pnpm test` — 197 testów (plugin-sdk 21, plugin-eve-fit 71, core, adapter, runtime) — **wszystkie zielone**
- `pnpm typecheck` — **bez błędów**
- `pnpm check:mcp` — **zgodność z zasadą niezależności od MCP potwierdzona**

## Instalacja
1. Pobierz podpisane APK z tego wydania (`app-release.apk`, arm64-v8a).
2. Zainstaluj na Androidzie (arm64-v8a) — zwykła instalacja APK.
3. Otwórz EVE → Ustawienia → Wtyczki → Zainstaluj „EVE Fit” → aktywuj.
4. Zakładka „Fit” pojawi się w nawigacji dolnej.

## Wersje
- Aplikacja EVE: **0.8.2** (`versionCode` 18)
- Plugin EVE Fit: **0.1.0-alpha**
- OpenCode (wbudowany): 2.7.0 (arm64-v8a)

## Źródła
- Kod: `git tag v0.8.2` (commit SHA po pushu)
- Repozytorium: https://github.com/Grzesi-code/ProjektEVE

---
*Wydanie alpha — do testów na emulatorze i fizycznych urządzeniach. Znane ograniczenia opisane powyżej.*
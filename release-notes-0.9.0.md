# EVE 0.9.0 · EVE Fit 0.2.0

## Ogólne
Wydanie z planem żywieniowym, kalkulatorem ciała, konfiguratorem posiłku ze zdjęcia oraz interaktywnymi widżetami EVE i EVE Fit. Widżety zostały sprawdzone na emulatorze Android 16 (API 36): renderują się na ekranie głównym, przycisk `+250 ml` działa bez otwierania aplikacji i synchronizuje wodę z dziennikiem EVE Fit.

---

## Nowości

### EVE Fit — plan żywieniowy
- Ankieta z 10 pytaniami do lokalnego modelu: cel, dieta, liczba posiłków, godziny, czas gotowania, budżet, trening, unikane produkty, słodycze i uwagi.
- 7-dniowy plan posiłków z godzinami, przepisami, składnikami i krokami przygotowania, bilansem dnia, zamianą posiłków, listą zakupów i wskazówkami.
- Model wybiera przepisy z lokalnego katalogu 27 przepisów; kalorie i makro liczone są lokalnie. Przy braku odpowiedzi AI plan powstaje offline.
- Arkusz „Co teraz zjeść?” z propozycjami dopasowanymi do pory dnia, diety i unikanych produktów.

### EVE Fit — konfigurator posiłku ze zdjęcia
- Konfigurator otwiera się od razu po wyborze zdjęcia, z podglądem i wskaźnikiem analizy.
- Model zwraca nazwę dania, poziom pewności, pytanie doprecyzowujące, alternatywne nazwy składników i do trzech wariantów dania.
- Wybór wariantu lub nazwy składnika aktualizuje listę i automatycznie dopasowuje produkty w bazie.

### EVE Fit — kalkulator ciała i bilansu kalorycznego
- Profil ciała (płeć, wiek, wzrost, masa, aktywność, cel) wylicza BMI z kategorią WHO, prawidłowy zakres masy, BMR (Mifflin-St Jeor), TDEE, dzienny cel kcal, podział makro i zapotrzebowanie na wodę.
- Zapis profilu aktualizuje cele dnia i dzisiejsze ważenie; historia ważenia pokazuje trend.
- Wyniki trafiają do kontekstu czatu Fit i ankiety planu żywieniowego.

### Widżety EVE i EVE Fit
- **EVE Fit — dziennik dnia (4x3)**: kalorie z paskiem postępu, makro, woda, masa, następny posiłek z planu i przyciski szybkiego działania.
- Przycisk `+250 ml` działa bez otwierania aplikacji: natychmiast zwiększa licznik na widżecie i kolejkuje akcję, którą wtyczka zapisuje przy najbliższym uruchomieniu lub powrocie do ekranu Fit.
- **Przypomnienia i plan (4x2)**: dwa najbliższe posiłki z planu oraz przypomnienia wtyczek.
- Nowe uprawnienie wtyczek `widget` oraz metody `host.widget.setRows()`, `host.widget.setDashboard()` i `host.widget.takeActions()`.
- Na ekranie głównym Fit dodano licznik wody z przyciskiem `+250 ml`.

### Powiadomienia
- Przypomnienia o zaplanowanych posiłkach 10 minut przed godziną posiłku (najbliższe 7 dni, odświeżane przy starcie i zmianie planu).

---

## Zmiany
- **Widżet EVE**: nagłówek może być nadpisany tekstem z `subtitle`; zmiany przypomnień wtyczek i widżetu są kolejkowane, aby równoległe aktualizacje nie nadpisywały trwałych wkładów wtyczek.
- **Synchronizacja instrukcji sesji**: dotyka wyłącznie kluczy podanych w wywołaniu, nie kasuje instrukcji innych autorów.
- **EVE Fit** — plugin podniesiony do wersji `0.2.0` (`package.json`, manifest); aplikacja EVE do wersji `0.9.0` (`versionCode` 20).
- **System pluginów** — kontrakt wtyczek EVE (`packages/plugin-sdk`): manifest z uprawnieniami i wersją minimalną, publiczne API hosta oraz cykl życia instalacji, aktywacji, dezaktywacji i deinstalacji z usunięciem danych.
- **Adapter OpenCode**: metoda `generateWithImage` — jednorazowe zapytanie wizyjne w sesji tymczasowej, usuwanej po odpowiedzi.
- **Repozytorium publiczne**: README, `CONTRIBUTING.md` i `SECURITY.md` opisują zasady bezpiecznej publikacji; poprawiono linki i wymagania budowania.

## Poprawki
- Układy widżetów `eve_widget.xml` i `eve_fit_widget.xml` używają wyłącznie klas dozwolonych w `RemoteViews` (`FrameLayout` zamiast `View`/`Space`), co usuwa błąd „Can't load widget” na ekranie głównym.

## Pliki
- `EVE-0.9.0-arm64.apk` — APK podpisany kluczem release EVE, wyłącznie dla architektury arm64-v8a (Android 8+).

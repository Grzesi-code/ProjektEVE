# EVE 0.11.0 · EVE Fit 0.4.0

## Ogólne
Wydanie z Trenerem EVE (personalny trener i dietetyk sterowany lokalnie przez AI), nowym widżetem EVE Coach oraz rozbudowanymi powiadomieniami z akcjami. Widżet, przypomnienia i akcje zostały sprawdzone na emulatorze Android 16 (API 36). Trener działa również offline: przy braku silnika AI plan powstaje deterministycznie z lokalnych katalogów.

---

## Nowości

### Trener EVE
- Integralny plan dnia zamiast osobnych planów i przypomnień: posiłki na resztę dnia z porcjami, trening z biblioteki lub odpoczynek, cel nawodnienia oraz przypomnienia.
- Model otrzymuje pełny kontekst (bilans dnia, zjedzone posiłki, woda, profil ciała, trend masy, historia treningów, biblioteka planów, katalog przepisów, ankiety i check-in energii, czasu i notatki).
- Kalorie i makro liczone są lokalnie z przepisów; plan zapisuje się w SQLite, przechodzi na nowy dzień przy aktywacji i zastępuje przypomnienia oraz wiersze widżetu planu żywieniowego.
- Widok „Trener EVE” w zakładce Fit: check-in, przeliczenie planu, dodanie posiłku do dziennika, start treningu, przełącznik przypomnień.
- Adaptacyjne cele: sugestia korekty kalorii i makro na podstawie trendu masy z 21 dni, z przyciskiem zastosowania.
- Cotygodniowy przegląd: treningi, aktywność, seria kolejnych dni treningowych i zmiana masy.
- Adaptacja treningu do regeneracji: niska energia lub brak czasu w check-inie zamienia trening na odpoczynek.
- Inteligentne przypomnienia zależne od postępu dnia (na przykład brak zapisanych posiłków do 13:00).

### Widżet EVE Coach (4x2)
- Fokus dnia, następne działanie, postęp nawodnienia oraz przyciski `+250 ml` i `Zjedzone`.
- „Zjedzone” zapisuje następny zaplanowany posiłek do dziennika i oznacza go w planie trenera bez otwierania aplikacji.
- Widżet EVE Fit pokazuje dodatkowo linię trenera (fokus i następne działanie) oraz przycisk otwarcia trenera.

### Powiadomienia i akcje
- Kanał `eve.coach` dla przypomnień trenera z typami: posiłek, trening, woda, podsumowanie.
- Przyciski akcji: „Odłóż 15 min”, „+250 ml” oraz „Zjedzone” (zapis zaplanowanego posiłku).
- Trwałe powiadomienie postępu dnia (kalorie, woda, następne działanie) aktualizowane razem z widżetami.
- Akcje powiadomień i widżetów są kolejką drenażowaną przez wtyczkę i przeliczane po wykonaniu.
- Prośba o uprawnienie powiadomień przy włączaniu przypomnień i generowaniu planu trenera.

### Interfejs
- Nawigacja gestami: przesunięcie w prawo cofa ekran (`SwipeBackView`, `useSwipeBack`), w tym wewnętrzny stos widoków EVE Fit.
- Arkusze dolne (`Sheet`) można przeciągnąć w dół, aby zamknąć.

---

## Zmiany
- **EVE Fit** — wtyczka podniesiona do wersji `0.4.0` (`package.json`, manifest, `minCoreVersion: 0.11.0`).
- **EVE** — wersja `0.11.0` (`versionCode` 22).
- **Kontrakt wtyczek** — kategorie powiadomień `reminder` i `coach`, akcje `custom`, `snooze`, `water`, `payload`, `snoozeMinutes`, trwałe powiadomienie postępu, pola `focus` i `nextAction` oraz widżet EVE Coach (`updateCoachWidget`).

## Poprawki
- Widżet EVE Coach zawsze proponuje „Zjedzone” dla następnego posiłku, także gdy najbliższym działaniem jest przypomnienie o posiłku.
- Akcja wody z powiadomienia nie jest już kolejkowana dwukrotnie.

## Pliki
- `EVE-0.11.0-arm64.apk` — APK podpisany kluczem release EVE, wyłącznie dla architektury arm64-v8a (Android 8+).
- `EVE-0.11.0-brand.zip` — grafiki marki (PNG i SVG).

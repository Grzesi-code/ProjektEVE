# EVE Fit — Changelog

Wszystkie istotne zmiany wtyczki EVE Fit. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), wersjonowanie SemVer.

## [0.2.0] - 2027-01-02

### Added
- **Plan żywieniowy**: ankieta z 10 pytaniami do lokalnego modelu (cel, dieta, liczba
  posiłków, pierwsza i ostatnia godzina, czas gotowania, budżet, pora treningu, unikane
  produkty, słodycze i uwagi), rozbudowany 7-dniowy plan z godzinami posiłków, przepisami,
  składnikami i krokami przygotowania, bilansem dnia względem celów, zamianą posiłków, listą
  zakupów na tydzień, wskazówkami i szacunkiem nawodnienia. Model wybiera wyłącznie przepisy
  z lokalnego katalogu; kcal i makro liczone są lokalnie. Przy braku odpowiedzi AI lub
  błędnych dniach plan powstaje deterministycznie offline.
- **Podpowiedzi i dziennik**: arkusz „Co teraz zjeść?” z propozycjami dopasowanymi do pory
  dnia, diety i unikanych produktów oraz dodawanie zaplanowanych posiłków i podpowiedzi do
  dziennika.
- **Konfigurator posiłku ze zdjęcia**: okno konfiguratora otwiera się od razu po wyborze
  zdjęcia (z podglądem i wskaźnikiem analizy), a model zwraca nazwę dania, poziom pewności,
  pytanie doprecyzowujące przy niepewności, alternatywne nazwy składników i do trzech
  wariantów dania. Konfigurator pokazuje sugestię AI, pytanie oraz czytelne karty opcji;
  wybór wariantu lub nazwy składnika aktualizuje listę i automatycznie dopasowuje produkty
  w bazie. Stary format odpowiedzi modelu pozostaje obsługiwany.
- **Widżet EVE Fit — dziennik dnia (4x3)**: kalorie z paskiem postępu, makro, woda, masa
  i następny posiłek z planu; interaktywny przycisk `+250 ml` zapisuje wodę bez otwierania
  aplikacji (akcja jest kolejkowana natywnie i doliczana przy starcie lub powrocie do ekranu
  Fit). Na ekranie głównym Fit dodano licznik wody i przycisk `+250 ml`.
- **Profil ciała i kalkulator kalorii**: wiek, płeć, wzrost, masa, poziom aktywności i cel
  (redukcja, utrzymanie, budowa) wyliczają BMI z kategorią, prawidłowy zakres masy, BMR
  (Mifflin-St Jeor), TDEE, dzienny cel kcal z korektą celu i progiem bezpieczeństwa, makro
  (białko na kg, tłuszcze 25% kcal, węgle z reszty) oraz wodę. Zapis profilu ustawia cele
  dnia w dzienniku i zapisuje dzisiejsze ważenie; historia ważenia pokazuje trend. Wyniki
  kalkulatora są przekazywane do czatu Fit oraz promptu planu żywieniowego. Kalkulator ma
  charakter informacyjny i nie zastępuje porady lekarza ani dietetyka.
- **Przypomnienia i widżet**: powiadomienia o posiłkach 10 minut przed planowaną godziną
  (najbliższe 7 dni, odświeżane przy aktywacji, zmianie planu i dezaktywacji) oraz dwa
  najbliższe posiłki w widżecie EVE (uprawnienie `widget`, deep-link `eve://fit`). Czat Fit
  otrzymuje plan żywieniowy i preferencje w kontekście.

## [0.1.4] - 2027-01-02

Wydanie po testach emulatorowych wersji 0.8.3.

### Fixed
- **Dopasowanie produktów do zapytania**: punktacja zamieniona na symetryczne pokrycie tokenów
  (F1-podobne) z karą za dodatkowe tokeny produktu; kara dla krótkich zapytań, które
  dopasowywały produkty z sufiksem zmieniającym kategorię (np. zapytanie „masło” przestało
  dopasowywać „masło orzechowe”, „ser” — „ser topiony”). Wymagane progi: 0.7 (1 token),
  0.65 (2 tokeny), 0.5 (3+ tokeny).
- **Produkty lokalne**: rozszerzono wbudowaną bazę produktów (jaja, nabiał, pieczywo, ryż,
  makaron, kasze, płatki, mięso, ryby, warzywa, owoce, tłuszcze, orzechy, inne) oraz mapę
  aliasów („jajecznica”, „ser żółty”, „chleb tostowy” itd.) dla zapytań, których baza Open
  Food Facts nie obsługuje niezawodnie.
- **Czat Fit / czat główny**: zablokowane przewijanie podczas przeciągania i rozpędu;
  auto-przewijanie tylko przy faktycznym dociśnięciu do dna (próg 24 px).

### Changed
- Próg akceptacji dopasowania `MATCH_THRESHOLD` podniesiony z 0.55 do 0.6.

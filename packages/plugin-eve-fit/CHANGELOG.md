# EVE Fit — Changelog

Wszystkie istotne zmiany wtyczki EVE Fit. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), wersjonowanie SemVer.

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

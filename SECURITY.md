# Bezpieczeństwo

## Zgłoszenie luki

Napisz na [grzesi.code@gmail.com](mailto:grzesi.code@gmail.com) albo otwórz prywatne zgłoszenie
security na GitHubie (Settings → Security → Advisories). Prosimy o:

- opis problemu i wersję aplikacji (`Ustawienia → O aplikacji`),
- kroki odtworzenia lub dowód pojęcia,
- czy luka dotyczy danych użytkownika, kluczy API, silnika, czy budowania APK.

Odpowiadam zwykle w ciągu kilku dni. Poprawki trafiają do wersji `PATCH` (np. `0.6.3`) wraz z
wpisem w CHANGELOG-u.

## Zakres

**Zgłaszaj śmiało:**

- wyciek kluczy API, rozmów albo pamięci użytkownika,
- możliwość odczytu danych aplikacji przez inną aplikację,
- ukryte sieciowe połączenia poza dostawcą modelu / wyszukiwarką / kafelkami mapy,
- uszkodzenia budowania APK (podpis, uprawnienia, `exported` komponentów).

**Nie zgłaszaj jako luki:**

- faktu, że EVE łączy się z providerem modelu — to cała jej funkcja,
- brak certyfikacji F-Droid / Play (apki z GitHuba wymagają zgody na instalację z nieznanych źródeł),
- limitów darmowych modeli OpenCode Zen (to limit po stronie dostawcy).

## Model zabezpieczeń

- Silnik nasłuchuje wyłącznie na `127.0.0.1`, losowe hasło na każdy start, brak portów zewnętrznych.
- APK budowany z `minifyReleaseWithR8`, bez debuggable w wydaniu.
- Klucze API trzymane w prywatnym katalogu aplikacji; nigdy nie logowane.
- Brak serwerów EVE ⇒ brak atakowanego endpointu, brak tokenów sesji, brak baz danych poza telefonem.

## Podpis release

Wydania `0.x` są podpisywane kluczem debugowym (stąd apk z GitHuba wymaga zgody na instalację z
nieznanych źródeł). Zanim trafię do F-Droid i do stabilnych wersji `1.x`, wydam osobny keystore
i opublikuję jego odcisk palca w tej sekcji.

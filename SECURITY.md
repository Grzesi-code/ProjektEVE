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

## Repozytorium publiczne

Repozytorium jest publiczne, więc **dwa razy sprawdzaj, co trafia do commitów** — historia zostaje
z nami na zawsze. Nie wklejaj do zgłoszeń, PR-ów ani commitów kluczy API, haseł, zrzutów rozmów,
logów, danych osobowych ani lokalnych ścieżek. Jeśli sekret jednak trafi do historii: najpierw go
unieważnij, potem wyczyść historię (`git filter-repo` / BFG). Szczegóły w
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Podpis release

Od `0.6.3` APK-i z GitHuba są podpisywane **własnym kluczem release EVE** (PKCS12, RSA 4096,
alias `eve-release`, ważność do 22.12.2056). Odcisk do weryfikacji pobranego pliku:

```text
SHA-256: A0:2B:F2:E7:0C:4A:88:7E:78:E2:CB:F0:82:16:72:9F:EB:B5:84:F2:D6:FE:09:C5:6D:AD:2F:F3:82:61:49:21
SHA-1:   E3:E8:0C:C4:4A:23:AE:DD:10:2F:AE:1B:D4:7E:4F:05:49:A0:8C:CA
```

Weryfikacja na komputerze:

```bash
apksigner verify --print-certs EVE-0.6.3-arm64.apk
```

Keystore i hasła nie trafiły do repozytorium (`.gitignore`: `*.keystore`, `keystore/`,
`keystore.properties`). Instalacja nad wersją `0.6.x` podpisaną kluczem debug nie przejdzie —
 najpierw zrób eksport rozmów i odinstaluj starą aplikację.

Zanim trafię do F-Droid i do stabilnych wersji `1.x`, może potrzebny będzie osobny keystore
 pod reproducibility (F-Droid wymaga odtwarzalnych buildów) — wtedy opublikuję nowy odcisk tutaj.

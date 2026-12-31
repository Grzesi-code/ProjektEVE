# Bezpieczeństwo

## Zgłoszenie luki

Zgłoszenia: e-mail [grzesi.code@gmail.com](mailto:grzesi.code@gmail.com) lub prywatne zgłoszenie
security na GitHubie (Settings → Security → Advisories). Prosimy o:

- opis problemu i wersję aplikacji (`Ustawienia → O aplikacji`),
- kroki odtworzenia lub dowód pojęcia,
- informację, czy luka dotyczy danych użytkownika, kluczy API, silnika, czy budowania APK.

Odpowiedź zwykle w ciągu kilku dni. Poprawki trafiają do wersji `PATCH` (np. `0.6.3`) wraz z
wpisem w CHANGELOG-u.

## Zakres

**Należy zgłaszać:**

- wyciek kluczy API, rozmów lub pamięci użytkownika,
- możliwość odczytu danych aplikacji przez inną aplikację,
- ukryte sieciowe połączenia poza dostawcą modelu / wyszukiwarką / kafelkami mapy,
- uszkodzenia budowania APK (podpis, uprawnienia, `exported` komponentów).

**Poza zakresem zgłoszeń:**

- fakt, że EVE łączy się z providerem modelu — to podstawowa funkcja aplikacji,
- brak certyfikacji F-Droid / Play (aplikacje z GitHuba wymagają zgody na instalację z nieznanych źródeł),
- limity darmowych modeli OpenCode Zen (limit po stronie dostawcy).

## Model zabezpieczeń

- Silnik nasłuchuje wyłącznie na `127.0.0.1`, losowe hasło na każdy start, brak portów zewnętrznych.
- APK budowany z `minifyReleaseWithR8`, bez debuggable w wydaniu.
- Klucze API trzymane w prywatnym katalogu aplikacji; nigdy nie logowane.
- Brak serwerów EVE ⇒ brak atakowanego endpointu, brak tokenów sesji, brak baz danych poza telefonem.

## Repozytorium publiczne

Repozytorium jest publiczne, a historia commitów pozostaje dostępna. Przed każdym commitem należy
**dwukrotnie zweryfikować**, co trafia do repozytorium. Do zgłoszeń, PR-ów i commitów nie wolno
wklejać kluczy API, haseł, zrzutów rozmów, logów, danych osobowych ani lokalnych ścieżek. Jeśli
sekret trafi do historii, należy najpierw go unieważnić, a następnie wyczyścić historię
(`git filter-repo` lub BFG). Szczegóły w [`CONTRIBUTING.md`](CONTRIBUTING.md), a wymagania dla
asystentów AI w [`AGENTS.md`](AGENTS.md).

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
najpierw należy wyeksportować rozmowy i odinstalować starą aplikację.

Przed publikacją w F-Droid i stabilnymi wersjami `1.x` może być potrzebny osobny keystore
na potrzeby reprodukowalnych buildów (F-Droid wymaga odtwarzalnych buildów) — wtedy nowy odcisk
zostanie opublikowany w tym miejscu.

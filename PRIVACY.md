# Polityka prywatności EVE

*Obowiązuje od wersji 0.6.2. Dotyczy aplikacji EVE (`dev.eve.assistant`) na Androida.*

## Jednozdaniowa odpowiedź

EVE nie ma serwerów, więc nie ma nic, co mogłaby zebrać, wysłać albo sprzedać.

## Czego EVE nie robi

- nie zakłada kont i nie prosi o e-mail, telefon ani płatność,
- nie wysyła telemetrii, statystyk użycia, raportów awarii ani reklam i nie profiluje,
- nie czyta kontaktów, SMS-ów, kalendarza ani zdję „w tle”,
- nie udostępnia danych podmiotom trzecim — nie ma bowiem podmiotu, który je zbiera,
- nie zawiera SDK analitycznych ani mechanizmów śledzących (brak Firebase, Adjust, AppsFlyer itd.).

## Gdzie leżą dane

Wszystko w prywatnym katalogu aplikacji (`/data/data/dev.eve.assistant/`), dostępnym tylko dla EVE
(inne aplikacje nie mają do niego wstępu na Androidzie):

| Dane | Lokalizacja |
|---|---|
| rozmowy, wiadomości, historia | baza SQLite silnika OpenCode |
| pamięć i persona (`AGENTS.md`, `MEMORY.md`) | pliki w katalogu silnika |
| klucze providerów i wyszukiwarki | prywatny magazyn kluczy silnika |
| klucz NVIDIA NIM | zmienna środowiskowa procesu silnika |
| piny na mapie | lokalny magazyn aplikacji (`eve.places.v1`) |
| ustawienia, czcionka, motyw | lokalny magazyn aplikacji |
| dane wtyczek (np. EVE Fit: dziennik posiłków, plany, historia treningów, cele) | prywatny katalog aplikacji (baza SQLite wtyczki); zdjęcia posiłków tylko, gdy je zachowasz |

Klucze API nigdy nie są logowane ani wysyłane do EVE — trafiają wyłącznie do lokalnego procesu
OpenCode. Usunięcie aplikacji usuwa wszystkie te dane. Usunięcie wtyczki (Ustawienia → Wtyczki)
usuwa trwale wszystkie jej dane.

## Co opuszcza telefon

Tylko to, o co sam poprosisz, i tylko do usług, które sam wybierzesz:

1. **Provider modelu** — treść wiadomości (razem z załączonymi zdjęciami i plikami) trafia do
   providera wybranego w ustawieniach: OpenCode Zen (darmowe modele), OpenAI, Anthropic, Google,
   OpenRouter albo NVIDIA NIM.
2. **Wyszukiwanie w sieci** (tryby *Sieć* / *Deep Research*) — zapytania trafiają do dostawcy
   wyszukiwania wybranego w ustawieniach (domyślnie Exa, działa bez klucza) oraz do stron,
   które model uzna za istotne.
3. **Mapa** (tylko gdy ją otworzysz) — prośba o kafelki z `tile.openstreetmap.org`. EVE nie
   wysyła swojej lokalizacji; współrzędne trafiają do modelu wyłącznie wtedy, gdy sam załączysz
   miejsce w rozmowie.
4. **Lokalizacja urządzenia** — tylko po włączeniu „Moja lokalizacja” w załącznikach lub przycisku
   na mapie. Uprawnienie jest opcjonalne i możesz je cofnąć w ustawieniach Androida; EVE nie
   prowadzi historii lokalizacji.
5. **Wtyczki (tylko po zainstalowaniu, za zgodą)** — EVE Fit wysyła **nazwy produktów** (tekst)
   do publicznej bazy Open Food Facts (`world.openfoodfacts.org`, HTTPS, bez klucza i konta),
   żeby policzyć kalorie i makroskładniki. Nie wychodzą tam zdjęcia, dane profilu ani historia;
   zdjęcia posiłków trafiają wyłącznie do providera modelu, gdy sam je dodasz (jak w każdej
   rozmowie), a po rozpoznaniu są kasowane, chyba że je zachowasz. Zdjęcia zachowane i cała
   reszta danych wtyczki zostają na telefonie.

## Uprawnienia Androida

| Uprawnienie | Po co |
|---|---|
| `INTERNET` | rozmowa z lokalnym silnikiem (`127.0.0.1`) i z providerem modelu |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | „Moja lokalizacja” i mapa (opcjonalne) |
| `POST_NOTIFICATIONS` | powiadomienie o działającym silniku (można odrzucić) |
| `USE_BIOMETRIC`, `USE_FINGERPRINT` | opcjonalna blokada aplikacji |
| `RECORD_AUDIO` | deklarowane na zapas pod dyktowanie; EVE nie nagrywa |
| `READ`/`WRITE_EXTERNAL_STORAGE` (max SDK 32) | wybór plików i zapis eksportu na starych Androidach |

## Dzieci i wiek

EVE nie zbiera danych od nikogo, nie profiluje użytkowników i nie wyświetla reklam. Nie jest
kierowana do dzieci; nie wymaga logowania.

## Twoje dane

- **Eksport** — Ustawienia → Eksport rozmów zapisuje plik JSON na Twoim urządzeniu.
- **Usunięcie** — usunięcie rozmów, pamięci, kluczy albo całej aplikacji usuwa dane na zawsze.
  Kopia zapasowa po stronie EVE nie istnieje, bo EVE nie ma serwera.

## Zmiany tej polityki

Zmiany trafiają do tego pliku w repozytorium oraz do CHANGELOG-a; numer wersji aplikacji jest
wspólny dla kodu i dla tej polityki.

## Kontakt

Zagadnienia prywatności i bezpieczeństwa: [SECURITY.md](SECURITY.md) oraz
[github.com/Grzesi-code/ProjektEVE](https://github.com/Grzesi-code/ProjektEVE/issues).

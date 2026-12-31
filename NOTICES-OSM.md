# Mapy: OpenStreetMap, Leaflet i kafelki

Ekran „Mapa” w EVE (od `0.6.0`) korzysta z zewnętrznych, darmowych zasobów. EVE nie ma własnych
kafelków ani serwera map — to celowe: brak klucza API i brak pośrednika.

## OpenStreetMap

- Dane mapowe: © [OpenStreetMap](https://www.openstreetmap.org/copyright) i współpracownicy,
  na [licencji ODbL 1.0](https://www.openstreetmap.org/copyright).
- EVE pobiera **tylko kafelki** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`), i to wyłącznie
  gdy ekran mapy jest otwarty. EVE nie mapuje mapy w tle i nie odświeża jej bezczynnie.
- [Polityka użycia kafelków](https://operations.osmfoundation.org/policies/tiles/) wymaga
  widocznego atrybutu „© OpenStreetMap” — EVE wyświetla go w narożniku mapy.
- Współrzędne pinów są zapisywane lokalnie i nie są wysyłane do OSM.

## Leaflet

- [Leaflet 1.9.4](https://leafletjs.com) — BSD-2-Clause, autorzy i współpracownicy.
- EVE ładuje Leaflet z `unpkg.com` w WebView (CSS + JS). Brak klucza API, brak konta.
- Licencja: <https://github.com/Leaflet/Leaflet/blob/main/LICENSE>

## Styl

Kafelki są wyświetlane w monochromie (CSS `grayscale + invert`), aby pasowały do stylu Nothing OS.
Piny rysuje EVE (własne `divIcon`), czerwony kolor to akcent interfejsu EVE.

## Alternatywy

W celu uniknięcia połączeń z `openstreetmap.org` można zastąpić `OSM_TILES` w
`packages/core/src/mapHtml.ts` na własny serwer kafelków (np. `tile.openstreetmap.de`,
MapTiler, Nextzen). Domyślnie EVE nie wysyła lokalizacji do żadnego z nich.

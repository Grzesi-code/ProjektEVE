# EVE — identyfikacja wizualna

![Arkusz marki EVE](./preview.png)

## 1. Analiza marki

**Czym jest EVE.** Otwartoźródłowy (MIT) codzienny asystent AI na Androida. Działa lokalnie:
OpenCode jako silnik siedzi na telefonie (`127.0.0.1`), a rozmowy, pamięć i klucze providerów
zostają w prywatnym katalogu aplikacji. Bez konta, bez chmury EVE, bez subskrypcji, bez telemetrii.

**Jak wygląda.** Interfejs jest zbudowany wokół zasad Nothing OS (lokalna dokumentacja designu):

- czerń `#000000` jest tłem, nie ozdobą;
- biel `#FFFFFF` niesie treść i znak;
- czerwień `#D71921` pojawia się **tylko** tam, gdzie dzieje się akcja lub stan (aktywny
  przycisk, streaming, błąd);
- język form to pigułki, okrągłe przyciski, cienkie obwódki i siatka kropek (dot-matrix);
- typografia: Inter (UI, nagłówki) i JetBrains Mono (dane, kody, adresy).

**Wnioski dla logo.**

1. Znak musi być przede wszystkim **czarno-biały**, z jednym czerwonym akcentem — nie odwrotnie.
2. Musi działać jako ikona Androida (adaptive + monochrome) i czytać się przy 24–48 px.
3. Nie potrzebuje dosłownych symboli AI (iskra, mózg, robot, chmura). EVE to spokojny,
   codzienny asystent — logo powinno być geometryczne i pewne, a nie „technologicznie krzykliwe”.
4. Najmocniejszym zasobem marki jest **litera E** i skojarzenie z rozmową (E jak Eve, jak
   „evening”, jak pierwsza litera „rozmowy” w warstwie wizualnej). Warto oprzeć znak na E
   zbudowanym z linii tekstu, a nie na kolejnym bąbelku czatu.

## 2. Koncept: „Trzy linie. Jedna kropka.”

![Znak EVE](./png/eve-icon-rounded-1024.png)

Znak to **litera E zbudowana z trzech poziomych pigułek** — trzech linii rozmowy. Środkowa linia
jest krótsza i kończy się **czerwoną kropką**: to EVE, aktywna obecność asystenta, jednocześnie
kropka kończąca literę i sygnał „tu coś się dzieje” (ten sam język, co czerwony wskaźnik
streamingu w czacie).

- **E** — czytelne natychmiast, również w ikonie 48 px.
- **Trzy pigułki** — bezpośredni związek z komponentami UI (pigułki filtrów, przyciski, composer).
- **Czerwona kropka** — jedyny kolor w znaku; reszta jest biała na czerni.
- **Zero gradientów, cieni i dosłownych metafor** — zgodnie z zasadą „spokój” w designie EVE.
- **Skala** — w dużym rozmiarze znak czyta się jak lista wiadomości, w małym jak monogram E.

### Budowa znaku (siatka 1024 × 1024)

| Element | Wartość |
|---|---|
| Górna i dolna linia | `x=232`, szerokość `560`, wysokość `108`, promień `54` |
| Środkowa linia | `x=232`, szerokość `304`, wysokość `108`, promień `54` |
| Odstęp pionowy między liniami | `102` |
| Czerwona kropka | środek `(676, 512)`, promień `54` (ta sama wysokość co linie) |
| Odstęp linii środkowej od kropki | `86` |
| Pole znaku | `560 × 528`, środek `(512, 512)` |

Pole ochronne: co najmniej **wysokość jednej linii** (`108/1024`, czyli ~10,5% boku) z każdej
strony znaku. Kropka jest zawsze po prawej stronie środkowej linii i nigdy nie zmienia koloru
poza wariantem monochrome.

### Minimalne rozmiary

| Zastosowanie | Minimum |
|---|---|
| Ikona aplikacji (z tłem) | 24 px |
| Znak bez tła | 32 px |
| Pełny lockup poziomy | 160 px szerokości |

## 3. Warianty

| Wariant | Kiedy używać |
|---|---|
| `eve-icon` (pełny kwadrat 1024) | ikona aplikacji, sklepy, źródło do masek systemowych |
| `eve-icon-rounded` | podglądy, materiały promocyjne, favicon |
| `eve-adaptive-foreground` | warstwa pierwszego planu adaptive icon (znak w skali 0,8, bezpieczny margines) |
| `eve-monochrome` | ikona tematyczna Androida 13+ (wszystko białe, system nadaje kolor) |
| `eve-mark` | sam znak na przezroczystym tle (na czarnym lub ciemnym tle) |
| `eve-wordmark` | sam napis `EVE` (Inter Bold 700, tracking −0,04 em) |
| `eve-logo-horizontal` | znak + `EVE` w jednej linii, na ciemnym tle |
| `eve-logo-stacked` | znak nad `EVE` i tagline `TWÓJ ASYSTENT. TWÓJ TELEFON.` |
| `eve-splash` | splash screen 1152 × 1152 (czarne tło, znak + `EVE`) |
| `eve-banner` | baner 1600 × 900 (README, GitHub, social preview) |

Wersje SVG mają zamienione napisy na krzywe (outlines), więc nie wymagają instalowania fontów.
Kolory w SVG są wpisane jawnie (bez `currentColor`), żeby pliki działały wszędzie tak samo.

## 4. Kolory

| Rola | HEX | Użycie w logo |
|---|---|---|
| Czerń | `#000000` | tło ikony, splash, banerów |
| Biel | `#FFFFFF` | linie znaku, napis `EVE` |
| Czerwień Nothing | `#D71921` | wyłącznie kropka (akcent) |
| Czerwień tekstowa | `#FF4D55` | tylko drobne etykiety na czerni w materiałach marki |
| Szary | `#A1A1AA` | tagline, tekst pomocniczy |
| Obwódka | `#26262A` | linie, ramki, nieaktywne elementy |

Czerwień `#D71921` na czerni ma kontrast ≈ 3,6:1 — jest akcentem graficznym, nie tekstem.
Tekst pomocniczy zawsze używa szarości `#A1A1AA` lub bieli.

## 5. Typografia

- **Inter Bold 700** — napis `EVE`, tracking **−0,04 em** (ciasno, jak w onboardingu aplikacji).
- **Inter SemiBold 600 / Medium 500** — nagłówki i tekst w materiałach marki.
- **JetBrains Mono Medium 500** — tagline `TWÓJ ASYSTENT. TWÓJ TELEFON.`, wersaliki, tracking
  **0,12–0,16 em**.
- **JetBrains Mono Regular 400** — adresy, wersje, kody, drobne etykiety.

Tagline jest stały: **„TWÓJ ASYSTENT. TWÓJ TELEFON.”** — pochodzi z ekranu powitalnego i nie
zmienia się przy okazji nowych funkcji.

## 6. Zasady i anty-zasady

**Rób:**

- stawiaj znak na czerni lub ciemnej powierzchni `#0B0B0C` / `#111113`;
- zostawiaj co najmniej wysokość jednej linii znaku jako margines;
- używaj czerwieni tylko w kropce;
- w małych rozmiarach używaj wersji z tłem (ikona), nie samego znaku.

**Nie rób:**

- nie zamieniaj kropki na inny kolor ani nie dodawaj drugiej czerwonej kropki;
- nie rozciągaj znaku nieproporcjonalnie i nie obracaj go;
- nie dodawaj cieni, gradientów, świateł ani obwódek wokół linii;
- nie umieszczaj białego znaku na białym lub bardzo jasnym tle — marka jest projektowana
  na czerń i ciemne powierzchnie;
- nie skracaj tagline'u i nie zmieniaj wielkości liter w `EVE`.

## 7. Pliki

```text
brand/
├─ README.md
├─ preview.png                    # arkusz marki 1600 × 2360
├─ svg/                           # źródła wektorowe (outlines)
│  ├─ eve-icon.svg                # pełny kwadrat 1024, tło #000
│  ├─ eve-icon-rounded.svg
│  ├─ eve-adaptive-foreground.svg
│  ├─ eve-monochrome.svg
│  ├─ eve-mark.svg
│  ├─ eve-wordmark.svg
│  ├─ eve-logo-horizontal.svg     # przezroczyste tło
│  ├─ eve-logo-horizontal-on-dark.svg
│  ├─ eve-logo-stacked.svg
│  ├─ eve-splash.svg
│  ├─ eve-banner.svg
│  └─ eve-brand-sheet.svg
└─ png/
   ├─ eve-icon-1024.png
   ├─ eve-icon-512.png
   ├─ eve-icon-rounded-1024.png
   ├─ eve-adaptive-foreground-1024.png
   ├─ eve-adaptive-preview-1024.png      # podgląd na czerni
   ├─ eve-monochrome-1024.png
   ├─ eve-monochrome-preview-1024.png    # podgląd na czerni
   ├─ eve-mark-1024.png
   ├─ eve-mark-512.png
   ├─ eve-wordmark-800x400.png
   ├─ eve-logo-horizontal-1200x480.png
   ├─ eve-logo-horizontal-transparent-1200x480.png
   ├─ eve-logo-stacked-1200x1320.png
   ├─ eve-splash-1152.png
   ├─ eve-banner-1600x900.png
   └─ small-sizes.png                    # ikona 160 → 16 px
```

## 8. Wdrożenie w aplikacji

Logo jest już podłączone do projektu:

- `apps/mobile/assets/icon.png` — ikona 1024 × 1024 (pełny czarny kwadrat, bez zaokrągleń —
  launcher sam nakłada maskę),
- `apps/mobile/assets/adaptive-icon.png` — pierwszy plan adaptive icon (przezroczyste tło, znak
  w skali 0,8, mieści się w bezpiecznym kole 66 dp),
- `apps/mobile/assets/monochrome-icon.png` — ikona tematyczna Androida 13+,
- `apps/mobile/assets/splash-icon.png` — splash 1152 × 1152,
- `apps/mobile/app.json` — wpisy `icon`, `android.adaptiveIcon` (`foregroundImage`,
  `backgroundColor`, `monochromeImage`) oraz `splash` (`backgroundColor: #000000`).

W wygenerowanym projekcie `apps/mobile/android` podmieniono też zasoby natywne, żeby logo działało
od razu po kolejnym buildzie (katalog `android/` jest generowany i ignorowany w gicie):

- `mipmap-*/ic_launcher.webp`, `ic_launcher_round.webp` (48–192 px),
- `mipmap-*/ic_launcher_foreground.webp`, `ic_launcher_monochrome.webp` (108–432 px),
- `mipmap-anydpi-v26/ic_launcher.xml` i `ic_launcher_round.xml` (adaptive + monochrome),
- `drawable-*/splashscreen_logo.png` (288–1152 px, czarne tło),
- `values/colors.xml` — `iconBackground` i `splashscreen_background` ustawione na `#000000`.

Po zmianie wariantu/kolorystyki wystarczy podmienić pliki w `brand/` i odpowiadające im zasoby
w `apps/mobile/assets/` oraz `apps/mobile/android/app/src/main/res/`.

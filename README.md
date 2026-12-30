# EVE

**Status: `0.1.0-alpha.1` — plan i research (jeszcze bez kodu)**

EVE to **otwartoźródłowa (MIT) aplikacja-asystent AI na telefon** — działa jak ChatGPT /
Gemini, ale zamiast serwerów OpenAI gada z **Twoim własnym OpenCode**, który działa
**lokalnie na telefonie**:

```text
Telefon (EVE) → OpenCode na telefonie (localhost) → model (Twój klucz providera) → odpowiedź
```

Pytasz o cokolwiek: wyjaśnienia, pisanie tekstów, tłumaczenia, planowanie, pomysły,
analiza zdjęć, wyszukiwanie w sieci. Bez konta, bez chmury EVE, bez subskrypcji,
bez telemetrii, bez parowania z laptopem.

> **To NIE jest aplikacja do programowania.** Bez terminala, gita, repozytoriów, edytora
> kodu, diffów. To codzienny asystent — nie IDE.

## Zasady

- **Zero hostingu po stronie EVE.** Nie ma serwerów EVE, kont, subskrypcji IAP/Stripe, telemetrii.
- **Wszystko lokalnie na telefonie.** Rozmowy, historia, klucze providerów i silnik (OpenCode)
  siedzą w prywatnym storage aplikacji. Na zewnątrz wychodzą tylko zapytania do providera modelu
  (albo nic, jeśli używasz lokalnego modelu).
- **OpenCode = backend.** Ta sama rola, jaką serwery OpenAI pełnią dla aplikacji ChatGPT.
- **MIT.** Kod, buildy, APK — na GitHubie; bez „open core”.

## Dokumentacja

| Dokument | Co zawiera |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | Szczegółowy plan: wizja, zakres 0.1, architektura, ekrany, roadmapa zadań, testy, ryzyka |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Jak OpenCode jest backendem lokalnie na Androidzie (natywny build Bionic bez Linuksa lub fallback w proot; `opencode serve` na 127.0.0.1), modele (BYOK / lokalny model), opcjonalny „mój OpenCode” na własnym serwerze |
| [docs/RESEARCH.md](docs/RESEARCH.md) | Research: istniejące aplikacje, OpenCode V2 (API, klient, SDK, push, głos), uruchamianie OpenCode na Androidzie, porównanie stacków, bezpieczeństwo |
| [docs/MCP-INDEPENDENCE.md](docs/MCP-INDEPENDENCE.md) | Niezależność od MCP: rdzeń działa bez MCP, MCP może być opcjonalnym dodatkiem, jak to pilnujemy |
| [docs/VERSIONING.md](docs/VERSIONING.md) | Zasady wersjonowania (SemVer, kanały alpha/beta/stable, build numbers, changelog) |
| [CHANGELOG.md](CHANGELOG.md) | Historia zmian |

## W skrócie

- **Czym jest teraz:** plan i research, wersja `0.1.0-alpha.1`.
- **Produkt:** codzienny asystent AI w telefonie (chat jak ChatGPT/Gemini), open source MIT,
  na bazie OpenCode jako lokalnego backendu.
- **Platforma:** **tylko Android** (iOS nie jest wspierany).
- **Stack:** Expo / React Native + TypeScript, monorepo pnpm, adapter do `@opencode/client`,
  OpenCode jako natywna binarka aarch64 (Bionic, bez Linuksa) albo fallback w proot,
  `opencode serve` na `127.0.0.1`.
- **Pierwszy cel (`0.1.0`):** start lokalnego OpenCode, onboarding z kluczem providera,
  lista rozmów, czat na żywo (streaming, reasoning), wybór modelu, historia, markdown,
  obrazy w promptach, wyszukiwanie w sieci (jeśli skonfigurowane), ustawienia, biometria.
- **Po 0.1:** głos, pamięć/instrukcje własne, projekty, generowanie obrazów, integracje
  telefonu, opcjonalne MCP.

## Planowana struktura repo

```text
Projekt EVE/
├─ LICENSE                # MIT
├─ README.md
├─ CHANGELOG.md
├─ docs/
│  ├─ PLAN.md
│  ├─ ARCHITECTURE.md
│  ├─ RESEARCH.md
│  ├─ VERSIONING.md
│  └─ MCP-INDEPENDENCE.md
├─ apps/
│  └─ mobile/            # aplikacja Expo (tylko Android)
├─ packages/
│  ├─ core/              # domena: rozmowy, wiadomości, załączniki, modele
│  ├─ opencode-adapter/  # JEDYNE miejsce importujące @opencode/client
│  ├─ runtime/           # (Android) osadzony Linux + Bun + OpenCode, start/stop/aktualizacja
│  └─ ui/                # komponenty wspólne
└─ scripts/              # check-mcp-independence itd.
```

## Licencja

**MIT** — patrz `LICENSE` (do dodania przy `alpha.2`).

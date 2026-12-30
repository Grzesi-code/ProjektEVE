# Changelog

Wszystkie istotne zmiany w projekcie EVE. Format oparty na
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), wersjonowanie wg
[SemVer 2.0.0](https://semver.org/lang/pl/) z przedrostkami prerelease — szczegóły w
[docs/VERSIONING.md](docs/VERSIONING.md).

## [Unreleased]

### Added
- (planowane) fundament monorepo i pierwsze połączenie z OpenCode — `0.1.0-alpha.2`

## [0.1.0-alpha.1] — 2026-12-29

Pierwsze wydanie: plan i research, jeszcze bez kodu aplikacji.

### Added
- `README.md` — opis projektu, status, planowana struktura repo.
- `docs/ARCHITECTURE.md` — **OpenCode jako backend, wszystko lokalnie**: telefon (Android) →
  OpenCode na telefonie (`127.0.0.1` w osadzonym Linuksie) → model z kluczem użytkownika
  (BYOK / lokalny model) → odpowiedź; open source MIT, zero hostingu, zero kont, zero chmury;
  warstwy asystenta (czat, obrazy, web search, głos, pamięć, integracje telefonu), ryzyka, źródła.
- `docs/RESEARCH.md` — research: istniejące aplikacje (oficjalne OpenCode Mobile i klienci
  społecznościowi), możliwości OpenCode V2 (API, `@opencode/client`, `@opencode/sdk`, pairing,
  push, głos), hosting OpenCode w chmurze (§3.8), porównanie stacków, sposoby łączności
  z każdego miejsca, bezpieczeństwo, ryzyka i źródła.
- `docs/PLAN.md` — wizja (lokalny asystent AI na Androidzie, OpenCode jako backend, MIT),
  zakres 0.1 (in/out of scope), architektura
  (mobile + `services/cloud`), przepływy UX, ekrany, roadmapa `0.1.0-alpha.2` → `0.1.0`,
  testy, CI/CD, ryzyka, kierunki po 0.1.
- `docs/VERSIONING.md` — zasady wersjonowania SemVer z prerelease, kanały alpha/beta/stable,
  build numbers, proces wydawniczy.
- `docs/MCP-INDEPENDENCE.md` — zasada **niezależności od MCP** (nie zakaz): rdzeń działa
  w 100% bez MCP, MCP może istnieć jako opcjonalny dodatek (później, w osobnym module,
  za feature flagą), tabela funkcji, sposób egzekwowania (rozdział pakietów, check w CI,
  test „no-MCP”, przeglądy na koniec kamieni milowych).
- `CHANGELOG.md` — ten plik.

### Changed
- **Decyzja (30.12.2026): runtime = najpierw natywny build OpenCode pod Androida (Bionic, arm64,
  bez Linuksa) — droga A**; proot (B) tylko jako fallback. Kryteria A dopisane w
  `docs/ARCHITECTURE.md §2.1` (pełne `/api/*` + SSE, stabilny start, foreground service,
  start < ~5 s, rozsądny RAM/bateria).
- `docs/ARCHITECTURE.md §2.1`, `docs/PLAN.md`, `docs/RESEARCH.md §3.8`: runtime na Androidzie —
  **natywny build OpenCode/aarch64 (Bionic) bez Linuksa** jako rekomendacja (społecznościowe
  buildy: `bd-loser/opencode-bionic`, `DARKBOYJYOTI/termux-opencode`, `murafdev/opencode-termux`,
  `Astreele/opencode-android`), **minimalny rootfs w proot** jako fallback (wzorzec
  `opencode-mobile-next`). VM odrzucony jako overkill. Decyzja po spike'u `alpha.2`.
- **Ostateczny kierunek (29.12.2026):** EVE to **open source (MIT) codzienny asystent AI na
  Androidzie**, w którym **OpenCode jest lokalnym backendem na telefonie** (`opencode serve`
  na `127.0.0.1` w osadzonym środowisku Linux), a modele działają na kluczach użytkownika
  (BYOK) lub lokalnym modelu. **Zero hostingu, zero kont, zero chmury EVE, zero telemetrii.**
  Usunięto `docs/CLOUD.md` (EVE Cloud) i zastąpiono `docs/ARCHITECTURE.md`; przepisano
  `README.md`, `docs/PLAN.md`, `docs/RESEARCH.md`, `docs/MCP-INDEPENDENCE.md`,
  `docs/VERSIONING.md`. **Tylko Android** — iOS nie jest wspierany.
- Wcześniejsze notatki z tego samego dnia (EVE Cloud / Cloudflare Durable Object, potem
  warstwy „Projekt/workspace”, „Telefon jako pełny agent (Android)”, „parowanie z laptopem”)
  są **nieaktualne** — zastąpione kierunkiem lokalnym.
- `docs/RESEARCH.md §3.7`: audyt kodu oficjalnej aplikacji `anomalyco/opencode-mobile` —
  znaleziono realne użycie MCP (client-MCP WebSocket `/api/experimental/client-mcp`,
  MCP Apps, panel MCP w ustawieniach). EVE zachowuje niezależność: w 0.1 zero kodu MCP,
  później MCP tylko jako opcjonalny moduł.
- Polityka MCP przeformułowana z „zero MCP / zakaz” na **„niezależność od MCP”**:
  MCP może być, ale nigdy nie może być wymagany (`docs/PLAN.md`, `docs/RESEARCH.md §3.6`).
- *(historia tego samego dnia)* przejście przez kierunek „EVE Cloud” (odrzucony —
  użytkownik nie chce nic hostować) do kierunku finalnego: lokalny OpenCode na Androidzie.

[Unreleased]: https://example.invalid/eve/compare/v0.1.0-alpha.1...HEAD
[0.1.0-alpha.1]: https://example.invalid/eve/releases/tag/v0.1.0-alpha.1

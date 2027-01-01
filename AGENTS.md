# Zasady dla asystentów AI

Repozytorium jest publiczne i prowadzone w konwencji profesjonalnego projektu open source.
Asystenci AI pracujący w tym repozytorium mają obowiązek przestrzegać poniższych zasad.

## Styl komunikacji i dokumentacji

- Ton: neutralny, rzeczowy, formalny. Tryb rozkazujący lub bezosobowy („należy”, „dodać”).
- Brak emoji, wykrzykników, żartów, kolokwializmów, slangu i bezpośrednich zwrotów do
  czytelnika (podziękowań, próśb o uwagę, potocznych określeń).
- Brak zwrotów typowych dla asystentów AI (zapowiedzi gotowości, zapewnienia o pomocy, ocen
  stylu) oraz brak podpisów AI w kodzie, dokumentacji, commitach i PR-ach (np. „Generated with...”,
  „Co-Authored-By: AI”).
- Konkretne, kompletne zdania. Listy i tabele tylko wtedy, gdy poprawiają czytelność.
- Poprawna polszczyzna, polskie znaki, kodowanie UTF-8, bez emotikonów i potocznych skrótów.

## Bezpieczeństwo repozytorium

- **Nie edytuj `.gitignore` bez wyraźnej zgody użytkownika.** Każda zmiana tego pliku wymaga
  świadomej decyzji człowieka — od niego zależy, co trafi do publicznego repozytorium.
- Nie używaj `git add -f` ani w inny sposób nie omijaj `.gitignore` bez wyraźnej zgody użytkownika.
- Nie commituj i nie pushuj: sekretów, kluczy API, haseł, keystore’ów, plików `.env`, logów,
  danych osobowych, lokalnych ścieżek, katalogów `docs/`, `dist/`, `keystore/`,
  `apps/mobile/android/` ani `node_modules/`.
- Przed commitem przedstaw użytkownikowi `git status` oraz `git diff --cached` do akceptacji.
- Nie zmieniaj historii gita (rebase, amend, force push, `filter-repo`) bez wyraźnej zgody
  użytkownika.
- W razie wycieku sekretu: najpierw unieważnić klucz, następnie wyczyścić historię
  (`git filter-repo` lub BFG) i poinformować o zdarzeniu.

## Zakres projektu

- EVE działa lokalnie na telefonie: zero serwerów EVE, zero kont, zero telemetrii. OpenCode jest
  lokalnym backendem, a EVE klientem czatu.
- **System pluginów i EVE Fit (MVP 0.1) istnieją w kodzie** (`packages/plugin-sdk`,
  `packages/plugin-eve-fit`), ale nie były jeszcze zweryfikowane na urządzeniu — nie należy
  opisywać ich jako w pełni przetestowanych funkcji. Wtyczki są opcjonalne, instalowane za
  zgodą i komunikują się z rdzeniem wyłącznie przez publiczne API hosta (`PluginHost`).
- `packages/core` nie może importować `@opencode/client` ani zależeć od MCP
  (`pnpm check:mcp` weryfikuje tę zasadę).

## Weryfikacja zmian

Przed zgłoszeniem zmiany należy uruchomić:

```bash
pnpm test
pnpm typecheck
pnpm check:mcp
```

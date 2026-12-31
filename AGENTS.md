# Zasady dla asystentów AI

Repozytorium jest publiczne i prowadzone w konwencji profesjonalnego projektu open source.
Asystenci AI pracujący w tym repozytorium mają obowiązek przestrzegać poniższych zasad.

## Styl komunikacji i dokumentacji

- Ton: neutralny, rzeczowy, formalny. Tryb rozkazujący lub bezosobowy („należy”, „dodać”).
- Brak emoji, wykrzykników, żartów, kolokwializmów, slangu i zwrotów adresowanych bezpośrednio
  do czytelnika (np. „Dzięki, że chcesz pomóc!”, „Pamiętaj”, „śmiało”, „Spokojnie”,
  „dwa razy sprawdzaj, co wrzucasz”).
- Brak zwrotów typowych dla AI (np. „Mam nadzieję, że to pomoże”, „Gotowe!”, „Prosto i elegancko”)
  oraz brak podpisów AI w kodzie, dokumentacji, commitach i PR-ach (np. „Generated with...”,
  „Co-Authored-By: AI”).
- Konkretne, kompletne zdania. Listy i tabele tylko wtedy, gdy poprawiają czytelność.
- Poprawna polszczyzna, polskie znaki, kodowanie UTF-8, bez emotikonów i skrótów typu „XD”.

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
- **Pluginy i EVE Fit są w fazie planowania** — nie ma ich w kodzie ani w API. Nie należy ich
  opisywać jako działających funkcji.
- `packages/core` nie może importować `@opencode/client` ani zależeć od MCP
  (`pnpm check:mcp` weryfikuje tę zasadę).

## Weryfikacja zmian

Przed zgłoszeniem zmiany należy uruchomić:

```bash
pnpm test
pnpm typecheck
pnpm check:mcp
```

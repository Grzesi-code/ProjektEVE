import type { LocalConversationMeta } from './chat';

/** Per-chat assistant modes (toggles in the composer). */
export type ChatModes = {
  /** allow the model to use websearch / webfetch tools */
  webSearch: boolean;
  /** ask the model to reason deeply before answering */
  thinking: boolean;
  /** multi-step web research with a structured report */
  deepResearch: boolean;
};

/** Session instruction entry keys (synced through `adapter.syncSessionMemory`). */
export const MODE_INSTRUCTION_KEYS = {
  webSearch: 'eve.mode.websearch',
  thinking: 'eve.mode.thinking',
  deepResearch: 'eve.mode.research',
} as const;

/** Per-chat flags with sensible defaults; Deep Research always implies web search. */
export function resolveChatModes(meta: LocalConversationMeta | undefined, defaultWebSearch: boolean): ChatModes {
  const deepResearch = meta?.deepResearch ?? false;
  return {
    webSearch: deepResearch ? true : meta?.webSearch ?? defaultWebSearch,
    thinking: meta?.thinking ?? false,
    deepResearch,
  };
}

/**
 * Silent per-session instructions describing the active modes. Keys mapped to an empty string
 * are removed from the session. They are injected into the model context (not chat messages),
 * so toggling a mode changes the next reply without cluttering the visible conversation.
 */
export function modeInstructionEntries(modes: ChatModes): Record<string, string> {
  const webSearch = modes.deepResearch || modes.webSearch;
  const webSearchText = webSearch
    ? 'W tej rozmowie masz WŁĄCZONE wyszukiwanie w sieci. Gdy pytanie dotyczy aktualnych informacji, wydarzeń, cen, wersji, pogody, osób lub czegokolwiek, czego nie możesz potwierdzić z pewnością, użyj narzędzia websearch, a najważniejsze strony przeczytaj narzędziem webfetch. Przy faktach z sieci podawaj linki do źródeł.'
    : 'W tej rozmowie wyszukiwanie w sieci jest WYŁĄCZONE. Nie używaj narzędzi websearch ani webfetch. Odpowiadaj na podstawie swojej wiedzy i załączników; jeśli pytanie wymaga aktualnych informacji z sieci, powiedz o tym użytkownikowi.';

  const thinkingText = modes.thinking
    ? 'Tryb głębokiego myślenia: przed odpowiedzią dokładnie przeanalizuj problem krok po kroku, rozważ alternatywy, sprawdź własne wnioski i dopiero potem odpowiedz. Odpowiedź ma być przemyślana i rzetelna, ale bez zbędnego lania wody.'
    : '';

  const researchText = modes.deepResearch
    ? 'Tryb DEEP RESEARCH: użytkownik oczekuje dogłębnego raportu. Przeprowadź wieloetapowe badanie: sformułuj kilka zapytań (także po angielsku), wykonaj wiele wyszukiwań narzędziem websearch, przeczytaj najważniejsze strony narzędziem webfetch, porównaj i zweryfikuj informacje z różnych źródeł. Nie poprzestawaj na jednym wyszukiwaniu ani na jednym źródle. Na końcu napisz uporządkowany raport po polsku: najważniejsze wnioski, szczegóły, rozbieżności między źródłami oraz listę źródeł z linkami. Jeśli wyszukiwanie w sieci nie działa, wyraźnie to napisz.'
    : '';

  return {
    [MODE_INSTRUCTION_KEYS.webSearch]: webSearchText,
    [MODE_INSTRUCTION_KEYS.thinking]: thinkingText,
    [MODE_INSTRUCTION_KEYS.deepResearch]: researchText,
  };
}

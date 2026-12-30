import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addUserMessage,
  applyAdapterEvent,
  buildExtractionPrompt,
  buildSummaryPrompt,
  chatStateFromMessages,
  createChatState,
  failPendingUserMessage,
  fallbackSummary,
  memoryContextText,
  nextExtractionWindow,
  nextSummaryWindow,
  parseExtractedFacts,
  type AdapterEvent,
  type Attachment,
  type ChatState,
  type Message,
  type ModelInfo,
  type ModelRef,
  type SummaryTrigger,
} from '@eve/core';
import { describeError } from '@eve/opencode-adapter';
import { useApp } from './AppProvider';

/** `providerID/modelID` from settings, used before the live model list has loaded. */
function modelRefFromKey(key: string | undefined): ModelRef | undefined {
  if (!key) return undefined;
  const slash = key.indexOf('/');
  if (slash <= 0 || slash === key.length - 1) return undefined;
  return { providerID: key.slice(0, slash), modelID: key.slice(slash + 1) };
}

function modelRefFor(defaultModel: ModelInfo | undefined, modelKey: string | undefined): ModelRef | undefined {
  if (!defaultModel) return modelRefFromKey(modelKey);
  return { providerID: defaultModel.providerID, modelID: defaultModel.key.slice(defaultModel.providerID.length + 1) };
}

/** Manual "Streść teraz": allow a summary as soon as there is one complete exchange. */
const MANUAL_SUMMARY_TRIGGER: SummaryTrigger = { minMessages: 2, minChars: 1, minExchangeMessages: 2 };

export type ChatController = {
  state: ChatState;
  loading: boolean;
  /** error from loading history / sending a prompt (null when fine) */
  error: string | null;
  clearError: () => void;
  send: (text: string, attachments?: Attachment[]) => Promise<boolean>;
  stop: () => Promise<void>;
  retry: () => Promise<void>;
  reload: () => Promise<void>;
  /** true while a summary or long-term fact extraction is running in the background */
  memoryBusy: boolean;
  /** summarize the unsummarized part of this conversation right now */
  summarizeNow: () => Promise<void>;
};

/** Drives one conversation: loads history, applies SSE events, sends prompts, maintains memory. */
export function useChat(sessionID: string): ChatController {
  const {
    adapter,
    defaultModel,
    settings,
    bumpSessions,
    showNotice,
    refreshModels,
    memory,
    setSessionMemory,
    addExtractedFacts,
  } = useApp();
  const [state, setState] = useState<ChatState>(() => createChatState(sessionID));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryTick, setMemoryTick] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const processingMemoryRef = useRef(false);

  const reload = useCallback(async () => {
    if (!adapter) return;
    try {
      const messages = await adapter.getMessages(sessionID);
      setState(chatStateFromMessages(sessionID, messages));
    } catch (err) {
      setError(describeError(err));
    }
  }, [adapter, sessionID]);

  useEffect(() => {
    if (!adapter) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    adapter
      .getMessages(sessionID)
      .then((messages) => {
        if (!cancelled) setState(chatStateFromMessages(sessionID, messages));
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    adapter.watchSession(sessionID);
    const unsubscribe = adapter.subscribe((event: AdapterEvent) => {
      if (event.type === 'connection.state' || event.type === 'sessions.changed') return;
      setState((prev) => applyAdapterEvent(prev, event));
    });
    return () => {
      cancelled = true;
      unsubscribe();
      adapter.watchSession(undefined);
    };
  }, [adapter, sessionID]);

  const send = useCallback(
    async (text: string, attachments: Attachment[] = []): Promise<boolean> => {
      if (!adapter) {
        setError('Silnik nie jest jeszcze gotowy.');
        return false;
      }
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return false;
      setError(null);
      const images = attachments.map((a) => ({ uri: a.uri, mime: a.mime }));
      setState((prev) => addUserMessage(prev, trimmed, images));

      // Refresh what EVE remembers about the user and this chat before the model sees the prompt.
      const currentMemory = memoryRef.current;
      const sessionMemory = currentMemory.sessions[sessionID];
      const memoryText = currentMemory.settings.enabled ? memoryContextText(currentMemory) : '';
      const summaryText =
        currentMemory.settings.enabled && sessionMemory?.summary?.trim()
          ? `[Pamięć krótkotrwała EVE — streszczenie wcześniejszej części tej rozmowy]\n${sessionMemory.summary.trim()}`
          : '';
      try {
        await adapter.syncSessionMemory(sessionID, { memory: memoryText, summary: summaryText });
      } catch (err) {
        // Memory must never block a normal message.
        console.warn('[eve/memory] session sync failed', describeError(err));
      }

      try {
        await adapter.sendPrompt({
          sessionID,
          text: trimmed || 'Opisz załączone obrazy.',
          attachments,
          model: modelRefFor(defaultModel, settings.modelKey),
        });
        bumpSessions();
        return true;
      } catch (err) {
        const message = describeError(err);
        setState((prev) => failPendingUserMessage(prev, message));
        // A missing model is a common first-run error: refresh the list so the picker updates.
        void refreshModels();
        return false;
      }
    },
    [adapter, bumpSessions, defaultModel, refreshModels, sessionID, settings.modelKey],
  );

  /**
   * Background memory maintenance after a completed turn:
   *  - rolling short-term summary once enough new messages accumulated,
   *  - long-term fact extraction on every new exchange.
   * Runs only while the chat is idle; failures never disturb the conversation.
   */
  useEffect(() => {
    if (!adapter || !sessionID || !memory.settings.enabled || state.streaming) return;
    if (state.messages.length === 0) return;
    const autoSummary = memory.settings.autoSummary;
    const autoExtract = memory.settings.autoExtract;
    if (!autoSummary && !autoExtract) return;

    if (processingMemoryRef.current) {
      // A finish of the running job bumps memoryTick, which re-runs this effect.
      return;
    }

    const checkpoint = memoryRef.current.sessions[sessionID];
    const summaryWindow = autoSummary
      ? nextSummaryWindow(state.messages, checkpoint)
      : { needed: false as const, messages: [], transcript: '' };
    const extractWindow = autoExtract
      ? nextExtractionWindow(state.messages, checkpoint)
      : { needed: false as const, messages: [], transcript: '' };
    if (!summaryWindow.needed && !extractWindow.needed) return;

    const model = modelRefFor(defaultModel, settings.modelKey);
    processingMemoryRef.current = true;
    setMemoryBusy(true);
    void (async () => {
      try {
        if (summaryWindow.needed) {
          const previous = checkpoint?.summary;
          let summary = '';
          try {
            summary = (await adapter.generateText(buildSummaryPrompt(previous, summaryWindow.transcript), model)).trim();
          } catch (err) {
            console.warn('[eve/memory] summary model call failed', describeError(err));
          }
          if (!summary) summary = fallbackSummary(previous, summaryWindow.transcript);
          setSessionMemory(sessionID, {
            summary,
            throughMessageID: summaryWindow.throughMessageID,
            updatedAt: Date.now(),
          });
        }
        if (extractWindow.needed) {
          try {
            const existing = memoryRef.current.facts.map((f) => f.text);
            const raw = await adapter.generateText(buildExtractionPrompt(existing, extractWindow.transcript), model);
            const facts = parseExtractedFacts(raw);
            if (facts.length > 0) addExtractedFacts(facts);
          } catch (err) {
            console.warn('[eve/memory] fact extraction failed', describeError(err));
          }
          // Advance the checkpoint even on failure so a broken provider is not hammered every render.
          setSessionMemory(sessionID, { extractedThroughMessageID: extractWindow.throughMessageID });
        }
      } finally {
        processingMemoryRef.current = false;
        setMemoryBusy(false);
        setMemoryTick((t) => t + 1);
      }
    })();
  }, [
    adapter,
    sessionID,
    state.messages,
    state.streaming,
    memory.settings.enabled,
    memory.settings.autoExtract,
    memory.settings.autoSummary,
    defaultModel,
    settings.modelKey,
    setSessionMemory,
    addExtractedFacts,
    memoryTick,
  ]);

  const summarizeNow = useCallback(async () => {
    if (!adapter) {
      showNotice('Silnik nie jest jeszcze gotowy.');
      return;
    }
    if (processingMemoryRef.current) {
      showNotice('Pamięć jest już aktualizowana…');
      return;
    }
    const messages = stateRef.current.messages;
    const checkpoint = memoryRef.current.sessions[sessionID];
    const window = nextSummaryWindow(messages, checkpoint, MANUAL_SUMMARY_TRIGGER);
    if (!window.needed) {
      showNotice(messages.length < 2 ? 'Potrzebne są co najmniej dwie wiadomości.' : 'Streszczenie tej rozmowy jest aktualne.');
      return;
    }
    const model = modelRefFor(defaultModel, settings.modelKey);
    processingMemoryRef.current = true;
    setMemoryBusy(true);
    try {
      const previous = checkpoint?.summary;
      let summary = '';
      try {
        summary = (await adapter.generateText(buildSummaryPrompt(previous, window.transcript), model)).trim();
      } catch (err) {
        console.warn('[eve/memory] summary model call failed', describeError(err));
      }
      if (!summary) summary = fallbackSummary(previous, window.transcript);
      setSessionMemory(sessionID, {
        summary,
        throughMessageID: window.throughMessageID,
        updatedAt: Date.now(),
      });
      showNotice('Zapisano streszczenie rozmowy w pamięci krótkotrwałej.');
    } finally {
      processingMemoryRef.current = false;
      setMemoryBusy(false);
      setMemoryTick((t) => t + 1);
    }
  }, [adapter, defaultModel, sessionID, setSessionMemory, settings.modelKey, showNotice]);

  const stop = useCallback(async () => {
    if (!adapter) return;
    try {
      await adapter.interrupt(sessionID);
    } catch (err) {
      showNotice(describeError(err));
    }
  }, [adapter, sessionID, showNotice]);

  const retry = useCallback(async () => {
    const messages = stateRef.current.messages;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.role === 'user') {
        const text = m.parts.find((p): p is Extract<Message['parts'][number], { type: 'text' }> => p.type === 'text')?.text ?? '';
        const images = m.parts.filter((p) => p.type === 'image').map((p) => ({ id: p.id, uri: p.uri, mime: p.mime }));
        await send(text, images);
        return;
      }
    }
  }, [send]);

  return {
    state,
    loading,
    error: error ?? state.error ?? null,
    clearError: () => {
      setError(null);
      setState((prev) => ({ ...prev, error: undefined }));
    },
    send,
    stop,
    retry,
    reload,
    memoryBusy,
    summarizeNow,
  };
}

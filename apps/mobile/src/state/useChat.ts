import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addUserMessage,
  applyAdapterEvent,
  chatStateFromMessages,
  createChatState,
  failPendingUserMessage,
  type AdapterEvent,
  type Attachment,
  type ChatState,
  type Message,
} from '@eve/core';
import { describeError } from '@eve/opencode-adapter';
import { useApp } from './AppProvider';

/** `providerID/modelID` from settings, used before the live model list has loaded. */
function modelRefFromKey(key: string | undefined): { providerID: string; modelID: string } | undefined {
  if (!key) return undefined;
  const slash = key.indexOf('/');
  if (slash <= 0 || slash === key.length - 1) return undefined;
  return { providerID: key.slice(0, slash), modelID: key.slice(slash + 1) };
}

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
};

/** Drives one conversation: loads history, applies SSE events, sends prompts. */
export function useChat(sessionID: string): ChatController {
  const { adapter, defaultModel, settings, bumpSessions, showNotice, refreshModels } = useApp();
  const [state, setState] = useState<ChatState>(() => createChatState(sessionID));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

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
      try {
        await adapter.sendPrompt({
          sessionID,
          text: trimmed || 'Opisz załączone obrazy.',
          attachments,
          model: defaultModel
            ? { providerID: defaultModel.providerID, modelID: defaultModel.key.slice(defaultModel.providerID.length + 1) }
            : modelRefFromKey(settings.modelKey),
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
  };
}

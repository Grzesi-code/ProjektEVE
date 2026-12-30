import type {
  AdapterEvent,
  Conversation,
  ConversationSummary,
  Message,
  MessagePart,
  ModelInfo,
  ModelRef,
  TextPart,
  ReasoningPart,
  ToolPart,
} from './types';

/** State of an open conversation in the chat screen. */
export type ChatState = {
  sessionID: string;
  messages: Message[];
  /** true while an assistant turn is streaming */
  streaming: boolean;
  error?: string;
  /** local id of the optimistic user message currently being sent */
  pendingUserID?: string;
};

export function createChatState(sessionID: string, messages: Message[] = []): ChatState {
  return {
    sessionID,
    messages,
    streaming: messages.some((m) => m.status === 'streaming'),
  };
}

function nextID(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Optimistically add the user's message before the engine confirms it. */
export function addUserMessage(
  state: ChatState,
  text: string,
  images: { uri: string; mime: string }[] = [],
  files: { name: string; mime: string; size?: number }[] = [],
): ChatState {
  const parts: MessagePart[] = [];
  if (text.trim().length > 0) parts.push({ type: 'text', id: nextID('part'), text });
  for (const img of images) parts.push({ type: 'image', id: nextID('part'), uri: img.uri, mime: img.mime });
  for (const file of files) parts.push({ type: 'file', id: nextID('part'), name: file.name, mime: file.mime, size: file.size });
  const message: Message = {
    id: nextID('local'),
    role: 'user',
    parts,
    createdAt: Date.now(),
    status: 'complete',
  };
  return { ...state, messages: [...state.messages, message], pendingUserID: message.id, streaming: true, error: undefined };
}

/** Mark the optimistic message as failed (send error). */
export function failPendingUserMessage(state: ChatState, error: string): ChatState {
  return {
    ...state,
    streaming: false,
    error,
    messages: state.messages.map((m) =>
      m.id === state.pendingUserID ? { ...m, status: 'error' as const, error } : m,
    ),
  };
}

/** Reconcile the optimistic user message once the engine returns real ids. */
export function replacePendingUserMessage(state: ChatState, messageID: string, role: 'user' | 'assistant'): ChatState {
  if (role !== 'user' || !state.pendingUserID) return state;
  return {
    ...state,
    pendingUserID: undefined,
    messages: state.messages.map((m) => (m.id === state.pendingUserID ? { ...m, id: messageID } : m)),
  };
}

function upsertAssistant(
  messages: Message[],
  messageID: string,
  update: (msg: Message) => Message,
): Message[] {
  const idx = messages.findIndex((m) => m.id === messageID);
  if (idx === -1) {
    const base: Message = {
      id: messageID,
      role: 'assistant',
      parts: [],
      createdAt: Date.now(),
      status: 'streaming',
    };
    return [...messages, update(base)];
  }
  return messages.map((m, i) => (i === idx ? update(m) : m));
}

function upsertPart<T extends MessagePart>(parts: MessagePart[], partID: string, create: (existing?: T) => T): MessagePart[] {
  const idx = parts.findIndex((p) => p.id === partID);
  if (idx === -1) return [...parts, create(undefined)];
  return parts.map((p, i) => (i === idx ? create(p as T) : p));
}

function appendDelta(existing: string, delta: string): string {
  if (!delta) return existing;
  // Some providers resend a growing snapshot instead of a pure delta.
  if (delta.length > existing.length && delta.startsWith(existing) && existing.length > 0) return delta;
  return existing + delta;
}

/**
 * Pure reducer for adapter events. Unknown / foreign sessions are ignored.
 * Exported for tests; the app wraps it in a hook.
 */
export function applyAdapterEvent(state: ChatState, event: AdapterEvent): ChatState {
  if (event.type === 'connection.state' || event.type === 'sessions.changed') return state;
  if (event.type === 'resync') {
    if (event.sessionID !== state.sessionID) return state;
    const messages = event.messages;
    return {
      ...state,
      messages,
      streaming: messages.some((m) => m.status === 'streaming'),
      error: undefined,
    };
  }
  if (event.sessionID !== state.sessionID) return state;

  switch (event.type) {
    case 'message.started': {
      if (event.role === 'user') {
        return replacePendingUserMessage(state, event.messageID, 'user');
      }
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        role: 'assistant',
        status: m.status === 'complete' ? 'streaming' : m.status,
        model: event.model ?? m.model,
      }));
      return { ...state, messages, streaming: true, error: undefined };
    }
    case 'text.delta': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        status: 'streaming',
        parts: upsertPart<TextPart>(m.parts, event.partID, (existing) => ({
          type: 'text',
          id: event.partID,
          text: appendDelta(existing?.text ?? '', event.delta),
        })),
      }));
      return { ...state, messages: messages.map((m) => (m.id === event.messageID ? { ...m, parts: sortParts(m.parts) } : m)), streaming: true };
    }
    case 'reasoning.delta': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        status: 'streaming',
        parts: upsertPart<ReasoningPart>(m.parts, event.partID, (existing) => ({
          type: 'reasoning',
          id: event.partID,
          text: appendDelta(existing?.text ?? '', event.delta),
        })),
      }));
      return {
        ...state,
        messages: messages.map((m) => (m.id === event.messageID ? { ...m, parts: sortParts(m.parts) } : m)),
        streaming: true,
      };
    }
    case 'tool.started': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        status: 'streaming',
        parts: upsertPart<ToolPart>(m.parts, event.partID, (existing) => ({
          type: 'tool',
          id: event.partID,
          callID: event.callID,
          name: event.name,
          title: event.title ?? existing?.title,
          status: existing?.status === 'completed' ? 'completed' : 'running',
          input: event.input ?? existing?.input,
          output: existing?.output,
        })),
      }));
      return { ...state, messages: messages.map((m) => (m.id === event.messageID ? { ...m, parts: sortParts(m.parts) } : m)), streaming: true };
    }
    case 'tool.updated': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        parts: upsertPart<ToolPart>(m.parts, event.partID, (existing) => ({
          type: 'tool',
          id: event.partID,
          callID: existing?.callID ?? event.partID,
          name: existing?.name ?? 'tool',
          title: event.title ?? existing?.title,
          status: event.status ?? existing?.status ?? 'running',
          input: existing?.input,
          output: event.output ?? existing?.output,
          error: existing?.error,
        })),
      }));
      return { ...state, messages };
    }
    case 'tool.completed': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        parts: upsertPart<ToolPart>(m.parts, event.partID, (existing) => ({
          type: 'tool',
          id: event.partID,
          callID: existing?.callID ?? event.partID,
          name: existing?.name ?? 'tool',
          title: event.title ?? existing?.title,
          status: 'completed',
          input: existing?.input,
          output: event.output ?? existing?.output,
        })),
      }));
      return { ...state, messages };
    }
    case 'tool.error': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        parts: upsertPart<ToolPart>(m.parts, event.partID, (existing) => ({
          type: 'tool',
          id: event.partID,
          callID: existing?.callID ?? event.partID,
          name: existing?.name ?? 'tool',
          title: existing?.title,
          status: 'error',
          input: existing?.input,
          output: existing?.output,
          error: event.error,
        })),
      }));
      return { ...state, messages };
    }
    case 'message.completed': {
      const messages = upsertAssistant(state.messages, event.messageID, (m) => ({
        ...m,
        status: 'complete',
        cost: event.cost ?? m.cost,
        parts: finalizeTools(m.parts),
      }));
      return { ...state, messages };
    }
    case 'session.idle': {
      const messages = state.messages.map((m) =>
        m.status === 'streaming' ? { ...m, status: 'complete' as const, parts: finalizeTools(m.parts) } : m,
      );
      return { ...state, messages, streaming: false, pendingUserID: undefined };
    }
    case 'session.error': {
      const messages = state.messages.map((m) => {
        if (event.messageID ? m.id !== event.messageID : m.status !== 'streaming') return m;
        return { ...m, status: 'error' as const, error: event.error, parts: finalizeTools(m.parts) };
      });
      return { ...state, messages, streaming: false, error: event.error, pendingUserID: undefined };
    }
    default:
      return state;
  }
}

function finalizeTools(parts: MessagePart[]): MessagePart[] {
  return parts.map((p) => (p.type === 'tool' && p.status === 'running' ? { ...p, status: 'completed' as const } : p));
}

/** Stable order: reasoning, tools, text, images, files (reading order of a turn). */
function sortParts(parts: MessagePart[]): MessagePart[] {
  const order: Record<MessagePart['type'], number> = { reasoning: 0, tool: 1, text: 2, image: 3, file: 4 };
  // Array.prototype.sort is stable, so insertion order is kept within a type.
  return [...parts].sort((a, b) => order[a.type] - order[b.type]);
}

/** Rebuild chat state from the engine's message list (resync after reconnect). */
export function chatStateFromMessages(sessionID: string, messages: Message[]): ChatState {
  return createChatState(sessionID, sortMessages(messages));
}

export function sortMessages(messages: Message[]): Message[] {
  return [...messages].sort((a, b) => a.createdAt - b.createdAt);
}

/** Local, UI-only rename / favourite / delete / chat-mode helpers (the engine has no such flags). */
export type LocalConversationMeta = {
  favorite?: boolean;
  customTitle?: string;
  /** per-chat toggles; `undefined` means "use the global default" for web search, off for the rest */
  webSearch?: boolean;
  thinking?: boolean;
  deepResearch?: boolean;
};

export function applyLocalMeta(summary: ConversationSummary, meta: LocalConversationMeta | undefined): ConversationSummary {
  if (!meta) return summary;
  return {
    ...summary,
    favorite: meta.favorite ?? summary.favorite,
    title: meta.customTitle?.trim() ? meta.customTitle : summary.title,
  };
}

export function mergeConversations(
  remote: ConversationSummary[],
  localMeta: Record<string, LocalConversationMeta>,
): ConversationSummary[] {
  return remote
    .map((c) => applyLocalMeta(c, localMeta[c.id]))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterConversations(
  conversations: ConversationSummary[],
  query: string,
  filter: 'all' | 'favorites' | 'today',
  now: number = Date.now(),
): ConversationSummary[] {
  const q = query.trim().toLowerCase();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  return conversations.filter((c) => {
    if (filter === 'favorites' && !c.favorite) return false;
    if (filter === 'today' && c.updatedAt < startOfToday.getTime()) return false;
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      (c.preview?.toLowerCase().includes(q) ?? false) ||
      (c.model ? modelKey(c.model).toLowerCase().includes(q) : false)
    );
  });
}

export function modelKey(ref: ModelRef): string {
  return `${ref.providerID}/${ref.modelID}`;
}

export function parseModelKey(key: string): ModelRef | undefined {
  const idx = key.indexOf('/');
  if (idx <= 0 || idx === key.length - 1) return undefined;
  return { providerID: key.slice(0, idx), modelID: key.slice(idx + 1) };
}

/** Short, human-friendly model label, e.g. "claude-sonnet-4-6". */
export function shortModelName(model: ModelInfo | ModelRef | undefined): string {
  if (!model) return 'Wybierz model';
  if ('modelID' in model) return model.modelID;
  return model.name || model.id;
}

export function deriveTitle(text: string, max = 48): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Nowa rozmowa';
  if (cleaned.length <= max) return cleaned;
  const cut = cleaned.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

export function previewOf(message: Message | undefined, max = 110): string {
  if (!message) return '';
  const text = message.parts.find((p): p is TextPart => p.type === 'text')?.text ?? '';
  const cleaned = text.replace(/[#*`>_~]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? cleaned.slice(0, max).trimEnd() + '…' : cleaned;
}

export function toSummary(conversation: Conversation): ConversationSummary {
  const { messages, ...rest } = conversation;
  const last = messages[messages.length - 1];
  return { ...rest, messageCount: messages.length, preview: previewOf(last) };
}

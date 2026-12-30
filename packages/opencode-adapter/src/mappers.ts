import type {
  AdapterEvent,
  ConversationSummary,
  Message,
  MessagePart,
  ModelInfo,
  ToolCallStatus,
  ToolPart,
} from '@eve/core';
import { modelKey, parseModelKey } from '@eve/core';

/* ------------------------------------------------------------------ */
/* Loose structural types for the OpenCode v2 API payloads we consume  */
/* ------------------------------------------------------------------ */

export type ApiModelRef = { providerID: string; id: string; variant?: string };

export type ApiSession = {
  id: string;
  title?: string;
  time: { created: number; updated: number; archived?: number };
  model?: ApiModelRef;
  cost?: number;
  parentID?: string;
};

export type ApiModel = {
  id: string;
  modelID?: string;
  providerID: string;
  name: string;
  cost?: Array<{ input?: number; output?: number }>;
  limit?: { context?: number };
  enabled?: boolean;
};

export type ApiCredential = {
  id: string;
  integrationID: string;
  label?: string;
  active?: boolean;
};

export type ApiToolState = {
  status?: string;
  input?: unknown;
  content?: Array<{ type?: string; text?: string }>;
  error?: { message?: string };
};

export type ApiContent = {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  state?: ApiToolState;
};

export type ApiMessage = {
  id: string;
  type?: string;
  time?: { created?: number; completed?: number };
  text?: string;
  files?: Array<{
    data?: string;
    uri?: string;
    source?: { type?: string; uri?: string };
    mime?: string;
    name?: string;
  }>;
  content?: ApiContent[];
  model?: ApiModelRef;
  cost?: number;
  finish?: string;
  error?: { message?: string };
};

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export function mapModelRef(ref: ApiModelRef | undefined | null): { providerID: string; modelID: string } | undefined {
  if (!ref?.providerID || !ref?.id) return undefined;
  return { providerID: ref.providerID, modelID: ref.id };
}

export function mapSession(session: ApiSession): ConversationSummary {
  return {
    id: session.id,
    title: session.title?.trim() || 'Nowa rozmowa',
    createdAt: session.time.created,
    updatedAt: session.time.updated,
    favorite: false,
    model: mapModelRef(session.model),
  };
}

export function mapSessions(sessions: ApiSession[]): ConversationSummary[] {
  // Only top-level conversations (ignore sub-agent sessions).
  return sessions.filter((s) => !s.parentID && !s.time.archived).map(mapSession);
}

/* ------------------------------------------------------------------ */
/* Models & credentials                                                */
/* ------------------------------------------------------------------ */

export function mapModel(model: ApiModel, providerName?: string): ModelInfo {
  const id = model.modelID ?? model.id;
  const costs = model.cost ?? [];
  const first = costs[0];
  const free = first != null && (first.input ?? 0) === 0 && (first.output ?? 0) === 0;
  return {
    key: `${model.providerID}/${id}`,
    id: model.id,
    providerID: model.providerID,
    name: model.name || id,
    providerName: providerName ?? model.providerID,
    free,
    contextLimit: model.limit?.context,
    inputCost: first?.input,
    outputCost: first?.output,
  };
}

export function mapModels(models: ApiModel[], providerNames: Record<string, string> = {}): ModelInfo[] {
  return models
    .filter((m) => m.enabled !== false)
    .map((m) => mapModel(m, providerNames[m.providerID]));
}

/* ------------------------------------------------------------------ */
/* Messages (history / resync)                                         */
/* ------------------------------------------------------------------ */

const MAX_TOOL_OUTPUT = 4000;

function joinToolContent(content: Array<{ type?: string; text?: string }> | undefined): string | undefined {
  if (!content?.length) return undefined;
  const text = content
    .filter((c) => (c.type === 'text' || c.type == null) && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n')
    .trim();
  if (!text) return undefined;
  return text.length > MAX_TOOL_OUTPUT ? text.slice(0, MAX_TOOL_OUTPUT) + '…' : text;
}

function toolStatus(status: string | undefined): ToolCallStatus {
  switch (status) {
    case 'completed':
      return 'completed';
    case 'error':
      return 'error';
    default:
      return 'running';
  }
}

function stringField(input: unknown, keys: string[]): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  for (const key of keys) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

/** Friendly, short title for a tool card, e.g. "Szukam w sieci: pogoda Warszawa". */
export function deriveToolTitle(name: string, input?: unknown): string {
  const n = name.toLowerCase();
  const clip = (s: string) => (s.length > 64 ? s.slice(0, 61).trimEnd() + '…' : s);
  if (n.includes('websearch') || n.includes('web_search') || n === 'search') {
    const q = stringField(input, ['query', 'q', 'search', 'term']);
    return clip(q ? `Szukam w sieci: ${q}` : 'Szukam w sieci');
  }
  if (n.includes('webfetch') || n.includes('web_fetch') || n === 'fetch') {
    const url = stringField(input, ['url', 'uri']);
    let host = url;
    if (url) {
      try {
        host = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        host = url;
      }
    }
    return clip(host ? `Czytam stronę: ${host}` : 'Czytam stronę');
  }
  if (n === 'read') {
    const p = stringField(input, ['filePath', 'path', 'file']);
    return clip(p ? `Czytam: ${p.split(/[\\/]/).pop()}` : 'Czytam plik');
  }
  if (n === 'bash' || n === 'shell') return 'Uruchamiam polecenie';
  if (n === 'edit' || n === 'write') return 'Zapisuję zmiany';
  if (n === 'glob' || n === 'grep' || n === 'list') return 'Przeglądam pliki';
  if (n === 'task' || n === 'agent') return 'Zlecam podzadanie';
  return name;
}

export function mapToolPart(content: ApiContent, index: number): ToolPart {
  const state = content.state ?? {};
  const callID = content.id ?? `tool-${index}`;
  const name = content.name ?? 'tool';
  const status = toolStatus(state.status);
  return {
    type: 'tool',
    id: `tool-${callID}`,
    callID,
    name,
    title: deriveToolTitle(name, state.input),
    status,
    input: state.input,
    output: joinToolContent(state.content),
    error: status === 'error' ? state.error?.message ?? 'Narzędzie zgłosiło błąd' : undefined,
  };
}

const PART_ORDER: Record<MessagePart['type'], number> = { reasoning: 0, tool: 1, text: 2, image: 3, file: 4 };

/** Same reading order as the chat reducer: reasoning → tools → text → images → files. */
export function sortPartsForDisplay(parts: MessagePart[]): MessagePart[] {
  return [...parts].sort((a, b) => PART_ORDER[a.type] - PART_ORDER[b.type]);
}

/** Map the engine's message list (usually newest-first) to domain messages (oldest-first). */
export function mapMessages(apiMessages: ApiMessage[]): Message[] {
  const out: Message[] = [];
  for (const m of apiMessages) {
    const createdAt = m.time?.created ?? 0;
    if (m.type === 'user') {
      const parts: MessagePart[] = [];
      const text = m.text?.trim();
      if (text) parts.push({ type: 'text', id: 'text', text: m.text! });
      (m.files ?? []).forEach((f, i) => {
        const mime = f.mime ?? '';
        if (mime.startsWith('image/')) {
          const uri = f.uri ?? f.source?.uri ?? (f.data ? `data:${mime};base64,${f.data}` : undefined);
          if (uri) parts.push({ type: 'image', id: `img-${i}`, uri, mime });
          return;
        }
        // Non-image files: show a compact chip with the file name (the content stays in the engine).
        parts.push({ type: 'file', id: `file-${i}`, name: f.name ?? 'plik', mime: mime || 'application/octet-stream' });
      });
      out.push({ id: m.id, role: 'user', parts, createdAt, status: 'complete' });
    } else if (m.type === 'assistant') {
      const parts: MessagePart[] = [];
      (m.content ?? []).forEach((c, i) => {
        if (c.type === 'text') parts.push({ type: 'text', id: `t${i}`, text: c.text ?? '' });
        else if (c.type === 'reasoning') parts.push({ type: 'reasoning', id: `r${i}`, text: c.text ?? '' });
        else if (c.type === 'tool') parts.push(mapToolPart(c, i));
      });
      const failed = Boolean(m.error);
      const done = Boolean(m.finish) || m.time?.completed !== undefined;
      out.push({
        id: m.id,
        role: 'assistant',
        parts: sortPartsForDisplay(parts),
        createdAt,
        status: failed ? 'error' : done ? 'complete' : 'streaming',
        error: m.error?.message,
        model: mapModelRef(m.model),
        cost: m.cost,
      });
    }
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

/* ------------------------------------------------------------------ */
/* SSE events → domain events                                          */
/* ------------------------------------------------------------------ */

type AnyEvent = { type?: string; data?: Record<string, any> };

function errorMessage(err: unknown): string {
  if (err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return 'Nieznany błąd silnika';
}

/**
 * Map one OpenCode v2 SSE event to a domain event. Returns null for events
 * the UI does not care about (heartbeats, usage, model selection, …).
 */
export function mapEvent(raw: unknown): AdapterEvent | null {
  const evt = raw as AnyEvent;
  const type = evt?.type;
  const d = evt?.data;
  if (!type || !d) return null;

  switch (type) {
    case 'session.text.started':
    case 'session.reasoning.started':
      return {
        type: 'message.started',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        role: 'assistant',
      };
    case 'session.text.delta':
      return {
        type: 'text.delta',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `t${d.ordinal}`,
        delta: String(d.delta ?? ''),
      };
    case 'session.reasoning.delta':
      return {
        type: 'reasoning.delta',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `r${d.ordinal}`,
        delta: String(d.delta ?? ''),
      };
    case 'session.tool.input.started':
      return {
        type: 'tool.started',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `tool-${d.id}`,
        callID: String(d.id),
        name: String(d.name ?? 'tool'),
        title: deriveToolTitle(String(d.name ?? 'tool')),
      };
    case 'session.tool.called': {
      // The engine omits the tool name here when `session.tool.input.started` already
      // announced it; only re-emit with a title when the name is present in this payload.
      const name = typeof d.name === 'string' && d.name.length > 0 ? d.name : undefined;
      if (!name) return null;
      return {
        type: 'tool.started',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `tool-${d.id}`,
        callID: String(d.id),
        name,
        input: d.input,
        title: deriveToolTitle(name, d.input),
      };
    }
    case 'session.tool.success':
      return {
        type: 'tool.completed',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `tool-${d.id}`,
        output: joinToolContent(d.content),
      };
    case 'session.tool.failed':
      return {
        type: 'tool.error',
        sessionID: d.sessionID,
        messageID: d.assistantMessageID,
        partID: `tool-${d.id}`,
        error: errorMessage(d.error),
      };
    case 'session.execution.failed':
      return { type: 'session.error', sessionID: d.sessionID, error: errorMessage(d.error) };
    case 'session.step.failed':
      // Only a hard failure (content filter) ends the turn here; provider errors are
      // followed by session.retry.scheduled or session.execution.failed.
      if (d.finish === 'content-filter') {
        return {
          type: 'session.error',
          sessionID: d.sessionID,
          messageID: d.assistantMessageID,
          error: errorMessage(d.error),
        };
      }
      return null;
    case 'session.execution.succeeded':
    case 'session.execution.interrupted':
    case 'session.idle':
      return { type: 'session.idle', sessionID: d.sessionID };
    case 'session.created':
    case 'session.deleted':
    case 'session.renamed':
    case 'session.archived':
    case 'session.unarchived':
    case 'session.forked':
      return { type: 'sessions.changed', sessionID: d.sessionID ?? d.info?.id };
    default:
      return null;
  }
}

/** Normalised model ref for API calls (OpenCode wants `id`, EVE uses `modelID`). */
export function toApiModelRef(ref: { providerID: string; modelID: string }): ApiModelRef {
  return { providerID: ref.providerID, id: ref.modelID };
}

export function fromModelKey(key: string): ApiModelRef | undefined {
  const parsed = parseModelKey(key);
  return parsed ? toApiModelRef(parsed) : undefined;
}

export { modelKey };

import type { LocalConversationMeta } from './chat';
import type { ConversationSummary, Message } from './types';

/**
 * Shape of EVE's conversation export JSON (also written by Ustawienia → Eksportuj rozmowy and
 * Dane → Historia czatów). Kept in core so it can be unit-tested and reused by both screens.
 */
export type ConversationExportItem = {
  session: ConversationSummary;
  messages: Message[];
};

export type ConversationExportPayload = {
  exportedAt: string;
  app: 'EVE';
  version: string;
  conversations: Array<{
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    favorite: boolean;
    messages: Array<{
      id: string;
      role: Message['role'];
      createdAt: number;
      status: Message['status'];
      model: Message['model'];
      parts: Message['parts'];
    }>;
  }>;
};

export type BuildConversationExportInput = {
  version: string;
  /** ISO timestamp; defaults to now */
  exportedAt?: string;
  localMeta: Record<string, LocalConversationMeta>;
  items: ConversationExportItem[];
};

export function buildConversationExport(input: BuildConversationExportInput): ConversationExportPayload {
  return {
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    app: 'EVE',
    version: input.version,
    conversations: input.items.map(({ session, messages }) => ({
      id: session.id,
      title: session.title,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      favorite: session.favorite || Boolean(input.localMeta[session.id]?.favorite),
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        createdAt: m.createdAt,
        status: m.status,
        model: m.model,
        parts: m.parts,
      })),
    })),
  };
}

/** `eve-eksport-YYYY-MM-DD.json` (UTC date, same convention as the settings export). */
export function conversationExportFilename(now: Date = new Date()): string {
  return `eve-eksport-${now.toISOString().slice(0, 10)}.json`;
}

/** Polish plural for the number of conversations: 1 rozmowa, 2 rozmowy, 5 rozmów. */
export function conversationsLabel(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n === 1) return '1 rozmowa';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return `${n} rozmowy`;
  return `${n} rozmów`;
}

/** Polish plural for the number of messages: 1 wiadomość, 2 wiadomości, 5 wiadomości. */
export function messagesLabel(count: number): string {
  const n = Math.max(0, Math.floor(count));
  return n === 1 ? '1 wiadomość' : `${n} wiadomości`;
}

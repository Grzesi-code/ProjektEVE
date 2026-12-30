import { describe, expect, it } from 'vitest';
import {
  buildConversationExport,
  conversationExportFilename,
  conversationsLabel,
  messagesLabel,
} from '../src/export';
import type { ConversationSummary, Message } from '../src/types';

const session: ConversationSummary = {
  id: 'ses_1',
  title: 'Zakupy',
  createdAt: 1000,
  updatedAt: 2000,
  favorite: false,
};

const message: Message = {
  id: 'msg_1',
  role: 'user',
  createdAt: 1500,
  status: 'complete',
  parts: [{ type: 'text', id: 'p1', text: 'Kup mleko' }],
};

describe('conversation export payload', () => {
  it('builds the EVE export JSON shape with message parts and timestamps', () => {
    const payload = buildConversationExport({
      version: '0.5.0',
      exportedAt: '2026-12-30T10:00:00.000Z',
      localMeta: { ses_1: { favorite: true, customTitle: 'Moja nazwa' } },
      items: [{ session, messages: [message] }],
    });
    expect(payload).toEqual({
      exportedAt: '2026-12-30T10:00:00.000Z',
      app: 'EVE',
      version: '0.5.0',
      conversations: [
        {
          id: 'ses_1',
          title: 'Zakupy',
          createdAt: 1000,
          updatedAt: 2000,
          favorite: true,
          messages: [
            {
              id: 'msg_1',
              role: 'user',
              createdAt: 1500,
              status: 'complete',
              model: undefined,
              parts: [{ type: 'text', id: 'p1', text: 'Kup mleko' }],
            },
          ],
        },
      ],
    });
  });

  it('keeps a remote favorite and defaults exportedAt to now', () => {
    const payload = buildConversationExport({
      version: '0.5.0',
      localMeta: {},
      items: [{ session: { ...session, favorite: true }, messages: [] }],
    });
    expect(payload.conversations[0]!.favorite).toBe(true);
    expect(Number.isNaN(Date.parse(payload.exportedAt))).toBe(false);
  });

  it('creates the dated filename and Polish plurals', () => {
    expect(conversationExportFilename(new Date('2026-12-30T23:59:00.000Z'))).toBe('eve-eksport-2026-12-30.json');
    expect([0, 1, 2, 4, 5, 12, 14, 22, 25, 112].map(conversationsLabel)).toEqual([
      '0 rozmów',
      '1 rozmowa',
      '2 rozmowy',
      '4 rozmowy',
      '5 rozmów',
      '12 rozmów',
      '14 rozmów',
      '22 rozmowy',
      '25 rozmów',
      '112 rozmów',
    ]);
    expect([0, 1, 2, 5].map(messagesLabel)).toEqual(['0 wiadomości', '1 wiadomość', '2 wiadomości', '5 wiadomości']);
  });
});

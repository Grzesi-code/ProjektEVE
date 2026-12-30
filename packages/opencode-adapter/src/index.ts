import type { OpenCodeClient } from '@opencode/client';
import type {
  AdapterEvent,
  Attachment,
  ConversationSummary,
  Message,
  ModelInfo,
  PromptInput,
} from '@eve/core';
import { createTransport, describeError, type TransportOptions } from './transport';
import {
  mapEvent,
  mapMessages,
  mapModel,
  mapModels,
  mapSessions,
  toApiModelRef,
  type ApiCredential,
  type ApiMessage,
  type ApiModel,
  type ApiSession,
} from './mappers';
import { startEventStream, type ConnectionState, type EventStream } from './event-stream';

export { createTransport, describeError, basicAuthHeader, encodeBase64 } from './transport';
export * from './mappers';
export * from './event-stream';

export type EngineInfoLite = {
  version: string;
  pid: number;
  urls: string[];
};

export type CredentialInfo = {
  id: string;
  integrationID: string;
  label: string;
  active: boolean;
};

export type AdapterHandler = (event: AdapterEvent) => void;

export type SendPromptResult = { messageID: string };

/**
 * High-level OpenCode adapter used by the app. Everything the UI needs from the
 * engine goes through this object; no other module imports @opencode/client.
 */
export function createOpenCodeAdapter(options: TransportOptions) {
  const client: OpenCodeClient = createTransport(options);
  const handlers = new Set<AdapterHandler>();
  /** session currently open in the chat screen (resynced after reconnect) */
  let watchedSessionID: string | undefined;
  let stream: EventStream | undefined;
  let connectionState: ConnectionState = 'connecting';

  const emit = (event: AdapterEvent) => {
    for (const handler of handlers) {
      try {
        handler(event);
      } catch (err) {
        console.warn('[eve/adapter] handler error', err);
      }
    }
  };

  async function getMessages(sessionID: string): Promise<Message[]> {
    const res = await client.message.list({ sessionID, limit: 200 });
    return mapMessages((res.data ?? []) as unknown as ApiMessage[]);
  }

  async function resyncSession(sessionID: string): Promise<void> {
    try {
      const messages = await getMessages(sessionID);
      emit({ type: 'resync', sessionID, messages });
      emit({ type: 'sessions.changed', sessionID });
    } catch (err) {
      console.warn('[eve/adapter] resync failed:', describeError(err));
    }
  }

  async function handleRawEvent(raw: unknown): Promise<void> {
    const event = mapEvent(raw);
    if (!event) return;
    emit(event);
    if (event.type === 'session.idle' && event.sessionID === watchedSessionID) {
      // Canonical state after a finished turn (also reconciles optimistic ids).
      await resyncSession(event.sessionID);
    }
  }

  return {
    /** GET /api/info — cheap health check while the engine starts. */
    async info(): Promise<EngineInfoLite> {
      const info = await client.server.info();
      return { version: info.version, pid: info.pid, urls: info.urls ?? [] };
    },

    /* ---------------- conversations ---------------- */

    async listSessions(): Promise<ConversationSummary[]> {
      const res = await client.session.list({ limit: 100 });
      return mapSessions((res.data ?? []) as unknown as ApiSession[]);
    },

    async createSession(title?: string): Promise<ConversationSummary> {
      const session = await client.session.create(title ? { title } : {});
      const list = mapSessions([session as unknown as ApiSession]);
      return list[0]!;
    },

    async renameSession(sessionID: string, title: string): Promise<void> {
      await client.session.update({ sessionID, title });
    },

    async deleteSession(sessionID: string): Promise<void> {
      await client.session.remove({ sessionID });
    },

    getMessages,

    /* ---------------- chat ---------------- */

    async sendPrompt(input: PromptInput): Promise<SendPromptResult> {
      if (input.model) {
        await client.session.switchModel({
          sessionID: input.sessionID,
          model: toApiModelRef(input.model),
        });
      }
      const files = (input.attachments ?? []).map((a: Attachment) => ({
        uri: a.data ? `data:${a.mime};base64,${a.data}` : a.uri,
        source: { type: 'inline' as const },
        name: a.name,
      }));
      const res = await client.session.prompt({
        sessionID: input.sessionID,
        text: input.text,
        ...(files.length > 0 ? { files } : {}),
      });
      return { messageID: res.id };
    },

    /** Stop the current turn (session.interrupt). */
    async interrupt(sessionID: string): Promise<void> {
      await client.session.interrupt({ sessionID });
    },

    /* ---------------- models & keys ---------------- */

    async listModels(): Promise<{ models: ModelInfo[]; providerNames: Record<string, string> }> {
      const [modelsRes, providersRes] = await Promise.all([
        client.model.list({ types: ['chat'] }),
        client.provider.list(),
      ]);
      const providerNames: Record<string, string> = {};
      for (const p of providersRes.data ?? []) providerNames[p.id] = p.name;
      // Models returned by /api/model carry the provider name only on the provider list.
      return {
        models: mapModels((modelsRes.data ?? []) as unknown as ApiModel[], providerNames),
        providerNames,
      };
    },

    async getDefaultModel(): Promise<ModelInfo | null> {
      const res = await client.model.default();
      return res.data ? mapModel(res.data as unknown as ApiModel) : null;
    },

    async listCredentials(): Promise<CredentialInfo[]> {
      const list = (await client.credential.list()) as unknown as ApiCredential[];
      return (list ?? []).map((c) => ({
        id: c.id,
        integrationID: c.integrationID,
        label: c.label ?? '',
        active: c.active ?? false,
      }));
    },

    /** Stores a provider API key in the local OpenCode credential store. Never logged. */
    async saveKey(integrationID: string, key: string, label?: string): Promise<CredentialInfo> {
      const entry = (await client.credential.create({
        integrationID,
        label: label ?? integrationID,
        activate: true,
        value: { type: 'key', key },
      })) as unknown as ApiCredential;
      return {
        id: entry.id,
        integrationID: entry.integrationID,
        label: entry.label ?? '',
        active: entry.active ?? true,
      };
    },

    async removeCredential(credentialID: string): Promise<void> {
      await client.credential.remove({ credentialID });
    },

    /* ---------------- event stream ---------------- */

    /** Subscribe to mapped events. Returns an unsubscribe function. */
    subscribe(handler: AdapterHandler): () => void {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },

    watchSession(sessionID: string | undefined): void {
      watchedSessionID = sessionID;
    },

    getConnectionState(): ConnectionState {
      return connectionState;
    },

    /** Start the SSE loop (idempotent). Call stop() to tear it down. */
    start(): void {
      if (stream) return;
      stream = startEventStream(
        client,
        {
          onRawEvent: (raw) => {
            void handleRawEvent(raw);
          },
          onState: (state) => {
            connectionState = state;
            emit({ type: 'connection.state', state });
          },
          onReconnect: async () => {
            emit({ type: 'sessions.changed' });
            if (watchedSessionID) await resyncSession(watchedSessionID);
          },
        },
        { signal: undefined },
      );
    },

    stop(): void {
      stream?.stop();
      stream = undefined;
    },
  };
}

export type OpenCodeAdapter = ReturnType<typeof createOpenCodeAdapter>;

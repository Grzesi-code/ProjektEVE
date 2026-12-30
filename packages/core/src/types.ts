/** EVE domain types — shared by the adapter, runtime wrapper, UI and the app. */

export type ModelRef = {
  providerID: string;
  modelID: string;
};

export type ModelInfo = {
  /** `providerID/modelID` */
  key: string;
  id: string;
  providerID: string;
  name: string;
  providerName: string;
  /** true when the model is free of charge (e.g. OpenCode Zen free models) */
  free: boolean;
  contextLimit?: number;
  inputCost?: number;
  outputCost?: number;
};

export type ProviderInfo = {
  id: string;
  name: string;
  env: string[];
  /** provider has a usable credential configured in the local engine */
  configured: boolean;
};

export type EngineStatus = 'stopped' | 'starting' | 'running' | 'error';

export type EngineInfo = {
  status: EngineStatus;
  baseUrl: string;
  port: number;
  version?: string;
  pid?: number;
  error?: string;
};

export type Attachment = {
  id: string;
  /** image / document file / shared location */
  kind?: 'image' | 'file' | 'location';
  /** local uri, used for the thumbnail in the UI */
  uri: string;
  mime: string;
  name?: string;
  /** base64 payload sent to the engine (images and files) */
  data?: string;
  /** file size in bytes, for the attachment chip */
  size?: number;
  width?: number;
  height?: number;
  /** coordinates for `kind: 'location'` attachments */
  lat?: number;
  lon?: number;
};

export type ToolCallStatus = 'pending' | 'running' | 'completed' | 'error';

export type TextPart = { type: 'text'; id: string; text: string };
export type ReasoningPart = { type: 'reasoning'; id: string; text: string };
export type ToolPart = {
  type: 'tool';
  id: string;
  callID: string;
  name: string;
  title?: string;
  status: ToolCallStatus;
  input?: unknown;
  output?: string;
  error?: string;
};
export type ImagePart = { type: 'image'; id: string; uri: string; mime: string };
/** A non-image file attached to a user message (the engine keeps the content, the UI keeps name/mime). */
export type FilePart = { type: 'file'; id: string; name: string; mime: string; size?: number };

export type MessagePart = TextPart | ReasoningPart | ToolPart | ImagePart | FilePart;

export type MessageRole = 'user' | 'assistant';
export type MessageStatus = 'streaming' | 'complete' | 'error' | 'aborted';

export type Message = {
  id: string;
  role: MessageRole;
  parts: MessagePart[];
  createdAt: number;
  status: MessageStatus;
  error?: string;
  model?: ModelRef;
  /** tokens / cost reported by the engine for this assistant message */
  cost?: number;
};

export type ConversationSummary = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  favorite: boolean;
  model?: ModelRef;
  messageCount?: number;
  preview?: string;
};

export type Conversation = ConversationSummary & {
  messages: Message[];
};

/** Events emitted by the adapter (already mapped from OpenCode SSE). */
export type AdapterEvent =
  | { type: 'message.started'; sessionID: string; messageID: string; role: MessageRole; model?: ModelRef }
  | { type: 'text.delta'; sessionID: string; messageID: string; partID: string; delta: string }
  | { type: 'reasoning.delta'; sessionID: string; messageID: string; partID: string; delta: string }
  | { type: 'tool.started'; sessionID: string; messageID: string; partID: string; callID: string; name: string; title?: string; input?: unknown }
  | { type: 'tool.updated'; sessionID: string; messageID: string; partID: string; title?: string; output?: string; status?: ToolCallStatus }
  | { type: 'tool.completed'; sessionID: string; messageID: string; partID: string; output?: string; title?: string }
  | { type: 'tool.error'; sessionID: string; messageID: string; partID: string; error: string }
  | { type: 'message.completed'; sessionID: string; messageID: string; cost?: number }
  | { type: 'session.idle'; sessionID: string }
  | { type: 'session.error'; sessionID: string; messageID?: string; error: string }
  | { type: 'resync'; sessionID: string; messages: Message[] }
  /** the conversation list changed (created / renamed / deleted / finished a turn) */
  | { type: 'sessions.changed'; sessionID?: string }
  /** transport state of the SSE subscription */
  | { type: 'connection.state'; state: 'connecting' | 'online' | 'reconnecting' };

/** What the adapter exposes to the app. */
export type PromptInput = {
  sessionID: string;
  text: string;
  model?: ModelRef;
  attachments?: Attachment[];
  /** OpenCode agent id (default: "build" / first primary agent) */
  agent?: string;
};

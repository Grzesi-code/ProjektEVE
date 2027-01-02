/**
 * EVE plugin host API — the only surface through which a plugin talks to EVE.
 *
 * The host (the EVE app) implements this interface; plugins receive one
 * instance scoped to their own id. Everything a plugin can reach (storage,
 * notifications, model calls, chat sessions, navigation) goes through here —
 * there is no other back door into the core.
 */

/** `providerID/modelID` pair, mirroring the core model reference without importing it. */
export type PluginModelRef = { providerID: string; modelID: string };

export type PluginModelSummary = {
  key: string;
  name: string;
  providerName: string;
  free: boolean;
};

/** Namespaced key-value storage; every key is scoped to the plugin id by the host. */
export type PluginHostStorage = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Removes every key of this plugin (used on uninstall). */
  clear(): Promise<void>;
};

/** Notification channel groups exposed by the host. */
export type PluginNotificationCategory = 'reminder' | 'coach';

/**
 * One action button shown on a local notification.
 * `snooze` and `water` are handled natively; `custom` queues an action that
 * the plugin drains through `host.widget.takeActions()`.
 */
export type PluginNotificationAction = {
  action: string;
  label: string;
  kind: 'custom' | 'snooze' | 'water';
};

export type PluginReminderInput = {
  id: string;
  title: string;
  body: string;
  /** Epoch milliseconds. */
  at: number;
  deepLink?: string;
  /** Channel group; defaults to `reminder`. */
  category?: PluginNotificationCategory;
  /** Action buttons (max three). Handled natively or queued for the plugin. */
  actions?: PluginNotificationAction[];
  /** Opaque string returned with custom actions (e.g. a meal id). */
  payload?: string;
  /** Snooze delay used by the native `snooze` action, minutes (default 15). */
  snoozeMinutes?: number;
};

/** Persistent (ongoing) daily progress notification rendered by the host. */
export type PluginProgressNotification = {
  title: string;
  body: string;
  deepLink?: string;
  kcalEaten?: number;
  kcalGoal?: number;
  waterMl?: number;
  waterGoalMl?: number;
  nextText?: string;
};

/** Local notifications bridge (system channels; no push, no servers). */
export type PluginHostNotifications = {
  areEnabled(): boolean;
  requestPermission(): void;
  /** Immediate local notification. Returns false when notifications are off. */
  notify(input: {
    title: string;
    body: string;
    deepLink?: string;
    category?: PluginNotificationCategory;
  }): boolean;
  /** Adds or replaces one pending local reminder (survives reboots). */
  scheduleReminder(reminder: PluginReminderInput): boolean;
  cancelReminder(id: string): boolean;
  /** Shows or clears the persistent daily progress notification. */
  setProgress(progress: PluginProgressNotification | null): void;
};

export type GenerateOptions = {
  /** Extra system-style instruction injected for this generation only. */
  system?: string;
  model?: PluginModelRef;
};

/**
 * Model access through the shared local engine. One-shot generations never
 * create a visible conversation; chat sessions do.
 */
export type PluginHostAi = {
  defaultModel(): Promise<PluginModelRef | null>;
  listModels(): Promise<PluginModelSummary[]>;
  generateText(prompt: string, options?: GenerateOptions): Promise<string>;
  /**
   * One-shot generation with an image attachment (vision models). The image
   * is sent to the engine for this call only and is not stored in any chat.
   */
  generateWithImage(
    prompt: string,
    image: { base64: string; mime: string; name?: string },
    options?: GenerateOptions,
  ): Promise<string>;
  /** Creates (or reuses by title) a dedicated conversation for the plugin. */
  createChatSession(title: string): Promise<{ sessionID: string }>;
  /**
   * Merges silent per-session instructions (plugin persona + context). Keys
   * not mentioned stay untouched; an empty value removes the entry.
   */
  syncChatInstructions(sessionID: string, instructions: Record<string, string>): Promise<void>;
};

/** EVE card catalog access (the plugin may reference cards in its prompts). */
export type PluginHostCards = {
  /** The shared `eve-card` catalog prompt (same one the main chat uses). */
  prompt(): string;
};

/** One pre-formatted row contributed to the EVE home-screen widget. */
export type PluginWidgetRow = {
  line1: string;
  line2: string;
  deepLink?: string;
};

/** Rich daily snapshot rendered by the dashboard and coach widgets. */
export type PluginWidgetDashboard = {
  /** Day key `YYYY-MM-DD`, used by the host to discard stale water actions. */
  day: string;
  /** Short header subtitle, e.g. the next planned meal or the active plan name. */
  subtitle?: string;
  /** Short headline of the active coach plan or day mode. */
  focus?: string;
  kcalEaten: number;
  kcalGoal: number;
  kcalBurned?: number;
  protein: number;
  carbs: number;
  fat: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  waterMl: number;
  waterGoalMl: number;
  weightKg?: number | null;
  nextMeal?: { time: string; title: string };
  /** Id of the next planned coach meal (for the native "Zjedzone" quick action). */
  nextMealId?: string;
  /** Earliest upcoming meal, training or reminder from the active plan. */
  nextAction?: { time: string; title: string };
};

/** One queued interaction from a widget button or notification action. */
export type PluginWidgetAction = {
  /** Action kind, e.g. `water`, `coach-meal-done`, `coach-training-done`. */
  type: string;
  /** Numeric payload (for `water`: millilitres). */
  amount?: number;
  /** Reminder id when the action came from a notification button. */
  reminderId?: string;
  /** Opaque payload copied from the notification record. */
  payload?: string;
  /** Epoch milliseconds when the user tapped the button. */
  at: number;
};

/**
 * Home-screen widget contribution. The host merges rows from enabled plugins
 * with upcoming reminders (the widget renders at most three rows total), and
 * exposes a rich dashboard widget for the latest plugin snapshot.
 */
export type PluginHostWidget = {
  /** Replaces the rows contributed by this plugin; an empty array removes them. */
  setRows(rows: PluginWidgetRow[]): void;
  /** Replaces the rich dashboard snapshot; null removes it (plugin disabled). */
  setDashboard(dashboard: PluginWidgetDashboard | null): void;
  /** Returns and clears interactions queued by widget buttons since the last call. */
  takeActions(): Promise<PluginWidgetAction[]>;
};

/** The full host object handed to a plugin at activation time. */
export type PluginHost = {
  /** Running EVE core version (SemVer). */
  readonly coreVersion: string;
  /** Id of the plugin this host instance is scoped to. */
  readonly pluginID: string;
  storage: PluginHostStorage;
  notifications: PluginHostNotifications;
  ai: PluginHostAi;
  cards: PluginHostCards;
  widget: PluginHostWidget;
  /** In-app navigation (expo-router path, e.g. `/(tabs)`). */
  navigate(path: string): void;
  /** Opens a chat conversation screen by session id. */
  openChat(sessionID: string): void;
  /** Transient global notice at the bottom of the screen. */
  showNotice(text: string): void;
};
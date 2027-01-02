import { requireNativeModule } from 'expo-modules-core';
import type { EngineInfo, EngineStatus } from '@eve/core';

/** Ports tried in order when the default one is busy. */
export const ENGINE_PORTS = [4097, 4098, 4099] as const;
export const DEFAULT_PORT = ENGINE_PORTS[0];

export type NativeEngineInfo = {
  status: EngineStatus;
  pid: number;
  port: number;
  /** random password printed by `opencode serve`; empty until captured */
  password: string;
  startedAt: number;
  error: string | null;
  logPath: string;
};

/** Full engine info including the loopback base URL. */
export type RuntimeEngineInfo = NativeEngineInfo & { baseUrl: string };

/** Files EVE generates in the engine's global OpenCode config directory. */
export type MemoryFileName = 'AGENTS.md' | 'MEMORY.md';

/** One file found in the app's private storage; `path` is relative to the data dir (`files/...`, `cache/...`). */
export type NativeStorageFile = { path: string; bytes: number };

/** Raw storage scan returned by the Android runtime (classification lives in `@eve/core`). */
export type NativeStorageSnapshot = {
  files: NativeStorageFile[];
  /** true when the scan hit its entry cap; totals are a lower bound then */
  truncated: boolean;
  apkBytes: number;
  nativeLibBytes: number;
};

type EveRuntimeNativeModule = {
  getEngineInfo(): NativeEngineInfo;
  startEngine(port: number): boolean;
  stopEngine(): boolean;
  writeMemoryFile(name: MemoryFileName, content: string): boolean;
  deleteMemoryFile(name: MemoryFileName): boolean;
  readMemoryFile(name: MemoryFileName): string | null;
  writeOpenCodeConfig(json: string): boolean;
  writeSearchKeys(json: string): boolean;
  installApk(path: string): boolean;
  areNotificationsEnabled(): boolean;
  requestNotificationPermission(): boolean;
  notifyNow(category: string, title: string, body: string, deepLink: string): boolean;
  scheduleReminder(json: string): boolean;
  cancelReminder(id: string): boolean;
  listReminders(): string;
  syncReminders(json: string): boolean;
  updateProgressNotification(json: string): boolean;
  getNetworkStatus(): string;
  updateWidget(json: string): boolean;
  updateFitWidget(json: string): boolean;
  updateCoachWidget(json: string): boolean;
  takeWidgetActions(): string;
  hasClipboardImage(): boolean;
  getClipboardImage(): string | null;
  getStorageSnapshot(): NativeStorageSnapshot;
  clearStorageCache(): number;
  clearStorageModels(): number;
  clearStorageLogs(): number;
  clearStorageHistory(): number;
};

/** Notification categories (channels) — designed for extension; `chat`/`engine` are reserved. */
export type NotificationCategory = 'reminder' | 'coach' | 'update' | 'chat' | 'engine';

export type ReminderActionKind = 'custom' | 'snooze' | 'water';

export type ScheduledReminderAction = {
  action: string;
  label: string;
  kind: ReminderActionKind;
};

/** One locally scheduled reminder (mirrored natively for alarms + reboot survival). */
export type ScheduledReminder = {
  id: string;
  title: string;
  body: string;
  at: number;
  deepLink?: string;
  category?: 'reminder' | 'coach';
  actions?: ScheduledReminderAction[];
  payload?: string;
  snoozeMinutes?: number;
};

/** Internet connectivity as reported by ConnectivityManager (no test traffic is sent). */
export type NetworkStatus = { available: boolean; validated: boolean; type: 'none' | 'wifi' | 'cellular' | 'ethernet' | 'vpn' | 'other' };

const EMPTY_STORAGE: NativeStorageSnapshot = { files: [], truncated: false, apkBytes: 0, nativeLibBytes: 0 };

/** Scans private app storage (files, cache, databases, prefs) plus APK/lib sizes. Empty outside Android. */
export function getStorageSnapshot(): NativeStorageSnapshot {
  const native = getNative();
  if (!native) return { ...EMPTY_STORAGE, files: [] };
  try {
    const snap = native.getStorageSnapshot();
    return {
      files: Array.isArray(snap?.files) ? snap.files : [],
      truncated: Boolean(snap?.truncated),
      apkBytes: Number(snap?.apkBytes) || 0,
      nativeLibBytes: Number(snap?.nativeLibBytes) || 0,
    };
  } catch {
    return { ...EMPTY_STORAGE, files: [] };
  }
}

/**
 * Deletes the engine's chat history database files (`opencode*.db*`). ONLY call while the engine
 * is stopped — SQLite must not be writing to them. The engine recreates the DB on next start.
 */
export function clearStorageHistory(): number {
  const native = getNative();
  if (!native) return 0;
  try {
    return Number(native.clearStorageHistory()) || 0;
  } catch {
    return 0;
  }
}

/** Clears cache / code_cache / engine tmp (skips model files); returns freed bytes. */
export function clearStorageCache(): number {
  const native = getNative();
  if (!native) return 0;
  try {
    return Number(native.clearStorageCache()) || 0;
  } catch {
    return 0;
  }
}

/** Deletes cached model files only; returns freed bytes. */
export function clearStorageModels(): number {
  const native = getNative();
  if (!native) return 0;
  try {
    return Number(native.clearStorageModels()) || 0;
  } catch {
    return 0;
  }
}

/** Deletes engine logs (engine.log*, OpenCode log dirs); returns freed bytes. */
export function clearStorageLogs(): number {
  const native = getNative();
  if (!native) return 0;
  try {
    return Number(native.clearStorageLogs()) || 0;
  } catch {
    return 0;
  }
}

/** Writes `AGENTS.md` / `MEMORY.md` into the engine config dir. No-op outside Android. */
export function writeMemoryFile(name: MemoryFileName, content: string): boolean {
  const native = getNative();
  if (!native) return false;
  return native.writeMemoryFile(name, content);
}

/** Removes one generated memory file (used when memory is switched off). */
export function deleteMemoryFile(name: MemoryFileName): boolean {
  const native = getNative();
  if (!native) return false;
  return native.deleteMemoryFile(name);
}

/** Reads back a generated memory file; null when missing or outside Android. */
export function readMemoryFile(name: MemoryFileName): string | null {
  const native = getNative();
  if (!native) return null;
  return native.readMemoryFile(name);
}

/**
 * Writes EVE's generated `opencode.json` into the engine's global config dir. It selects the
 * web search provider (e.g. `{ websearch: { provider: 'exa' } }`). Returns false outside Android.
 */
export function writeOpenCodeConfig(config: Record<string, unknown>): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.writeOpenCodeConfig(JSON.stringify(config));
  } catch {
    return false;
  }
}

/**
 * Stores optional web search API keys by env var name (e.g. `{ EXA_API_KEY: '…' }`).
 * The engine service passes them to the OpenCode process on its next start. Never logged.
 */
export function writeSearchKeys(keys: Record<string, string>): boolean {
  const native = getNative();
  if (!native) return false;
  const clean: Record<string, string> = {};
  for (const [name, value] of Object.entries(keys)) {
    const trimmed = value.trim();
    if (trimmed) clean[name] = trimmed;
  }
  try {
    return native.writeSearchKeys(JSON.stringify(clean));
  } catch {
    return false;
  }
}

/**
 * Opens the Android system installer for a downloaded update APK (file URI from
 * `expo-file-system`). The user still confirms the install in the system dialog — silent
 * sideloading is not allowed on stock Android. Returns false outside Android / on failure.
 */
export function installApk(path: string): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.installApk(path);
  } catch {
    return false;
  }
}

/* ------------------------------ notifications ------------------------------ */

/** True when the system allows EVE to post notifications. False outside Android. */
export function areNotificationsEnabled(): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.areNotificationsEnabled();
  } catch {
    return false;
  }
}

/** Asks for POST_NOTIFICATIONS (Android 13+): system dialog or the app's notification settings. */
export function requestNotificationPermission(): void {
  try {
    getNative()?.requestNotificationPermission();
  } catch {
    // never block the UI on a permission prompt
  }
}

/** Posts an immediate notification for a category; `deepLink` (eve://…) opens the app on tap. */
export function notifyNow(category: NotificationCategory, title: string, body: string, deepLink?: string): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.notifyNow(category, title, body, deepLink ?? '');
  } catch {
    return false;
  }
}

/** Adds or replaces one pending reminder (epoch milliseconds). Past times are not armed. */
export function scheduleReminder(reminder: ScheduledReminder): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.scheduleReminder(JSON.stringify(reminder));
  } catch {
    return false;
  }
}

/** Cancels one pending reminder by id. */
export function cancelReminder(id: string): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.cancelReminder(id);
  } catch {
    return false;
  }
}

/** Pending reminders from the native mirror (JS storage stays the source of truth). */
export function listReminders(): ScheduledReminder[] {
  const native = getNative();
  if (!native) return [];
  try {
    const parsed = JSON.parse(native.listReminders()) as Array<Partial<ScheduledReminder>>;
    return parsed
      .filter((r): r is ScheduledReminder => typeof r?.id === 'string' && typeof r?.at === 'number')
      .map((r) => ({
        id: r.id,
        title: r.title ?? '',
        body: r.body ?? '',
        at: r.at,
        deepLink: r.deepLink || undefined,
        category: r.category === 'coach' ? 'coach' : r.category === 'reminder' ? 'reminder' : undefined,
        actions: Array.isArray(r.actions) ? r.actions : undefined,
        payload: r.payload || undefined,
        snoozeMinutes: typeof r.snoozeMinutes === 'number' ? r.snoozeMinutes : undefined,
      }));
  } catch {
    return [];
  }
}

/** Replaces the whole native pending mirror (boot sync). */
export function syncReminders(reminders: ScheduledReminder[]): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.syncReminders(JSON.stringify(reminders));
  } catch {
    return false;
  }
}

/** Persistent daily progress notification rendered by the native runtime. */
export type ProgressNotificationPayload = {
  title: string;
  body: string;
  deepLink?: string;
  kcalEaten?: number;
  kcalGoal?: number;
  waterMl?: number;
  waterGoalMl?: number;
  nextText?: string;
};

/** Shows or clears the ongoing daily progress notification. */
export function updateProgressNotification(payload: ProgressNotificationPayload | null): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.updateProgressNotification(payload ? JSON.stringify(payload) : 'null');
  } catch {
    return false;
  }
}

/* --------------------------------- widgets --------------------------------- */

/** One pre-formatted widget row (labels are built in JS, the widget only renders text). */
export type WidgetRow = { line1: string; line2: string; deepLink?: string };

/** Pushes the home-screen widget payload; the native provider rebuilds every instance. */
export function updateWidget(payload: { empty: boolean; rows: WidgetRow[]; subtitle?: string }): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.updateWidget(JSON.stringify(payload));
  } catch {
    return false;
  }
}

/** Rich dashboard snapshot accepted by the EVE Fit widget. */
export type FitWidgetPayload = {
  day: string;
  subtitle?: string;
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
  nextMealId?: string;
  nextAction?: { time: string; title: string };
};

/** Compact snapshot accepted by the EVE Coach widget. */
export type CoachWidgetPayload = {
  day: string;
  focus?: string;
  nextAction?: { time: string; title: string };
  /** Id of the next planned coach meal, used by the native "Zjedzone" quick action. */
  nextMealId?: string;
  waterMl: number;
  waterGoalMl: number;
  kcalEaten?: number;
  kcalGoal?: number;
  subtitle?: string;
};

/** One queued widget or notification quick interaction. */
export type WidgetAction = {
  type: string;
  amount?: number;
  reminderId?: string;
  payload?: string;
  at: number;
};

/** Pushes the EVE Fit dashboard payload; null clears the dashboard widget. */
export function updateFitWidget(payload: FitWidgetPayload | null): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.updateFitWidget(payload ? JSON.stringify(payload) : 'null');
  } catch {
    return false;
  }
}

/** Pushes the EVE Coach widget payload; null clears it. */
export function updateCoachWidget(payload: CoachWidgetPayload | null): boolean {
  const native = getNative();
  if (!native) return false;
  try {
    return native.updateCoachWidget(payload ? JSON.stringify(payload) : 'null');
  } catch {
    return false;
  }
}

/** Returns and clears widget button interactions queued while the app was closed. */
export function takeWidgetActions(): WidgetAction[] {
  const native = getNative();
  if (!native) return [];
  try {
    const parsed = JSON.parse(native.takeWidgetActions()) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .filter((item) => typeof item.type === 'string' && typeof item.at === 'number')
      .map((item) => ({
        type: item.type as string,
        amount: typeof item.amount === 'number' && Number.isFinite(item.amount) ? item.amount : undefined,
        reminderId: typeof item.reminderId === 'string' ? item.reminderId : undefined,
        payload: typeof item.payload === 'string' ? item.payload : undefined,
        at: item.at as number,
      }));
  } catch {
    return [];
  }
}

/* --------------------------------- network --------------------------------- */

/**
 * Internet connectivity status from ConnectivityManager. `validated` distinguishes "connected to
 * a network" from "the network actually reaches the internet" (captive portals, broken Wi-Fi).
 */
export function getNetworkStatus(): NetworkStatus {
  const fallback: NetworkStatus = { available: false, validated: false, type: 'none' };
  const native = getNative();
  if (!native) return fallback;
  try {
    const parsed = JSON.parse(native.getNetworkStatus()) as Partial<NetworkStatus>;
    const type = parsed.type;
    return {
      available: Boolean(parsed.available),
      validated: Boolean(parsed.validated),
      type: type === 'wifi' || type === 'cellular' || type === 'ethernet' || type === 'vpn' || type === 'other' ? type : 'none',
    };
  } catch {
    return fallback;
  }
}

/* -------------------------------- clipboard -------------------------------- */

/** True when the system clipboard holds an image (cheap check; requires app focus on Android 10+). */
export function hasClipboardImage(): boolean {
  try {
    return getNative()?.hasClipboardImage() ?? false;
  } catch {
    return false;
  }
}

/** First clipboard image as base64 (no data: prefix), null when absent or over 25 MB. */
export function getClipboardImage(): string | null {
  try {
    return getNative()?.getClipboardImage() ?? null;
  } catch {
    return null;
  }
}

function getNative(): EveRuntimeNativeModule | null {
  try {
    return requireNativeModule<EveRuntimeNativeModule>('EveRuntime');
  } catch {
    return null;
  }
}

/** True when the Android runtime module is linked (always true in release/debug APK builds). */
export function isRuntimeAvailable(): boolean {
  return getNative() !== null;
}

function normalize(info: NativeEngineInfo): RuntimeEngineInfo {
  const port = info.port || DEFAULT_PORT;
  return { ...info, port, baseUrl: `http://127.0.0.1:${port}` };
}

/** Current engine state as known by the native foreground service. */
export function getRuntimeInfo(): RuntimeEngineInfo {
  const native = getNative();
  if (!native) {
    return {
      status: 'stopped',
      pid: -1,
      port: DEFAULT_PORT,
      password: '',
      startedAt: 0,
      error: 'Moduł natywny EVE nie jest dostępny w tej kompilacji.',
      logPath: '',
      baseUrl: `http://127.0.0.1:${DEFAULT_PORT}`,
    };
  }
  try {
    return normalize(native.getEngineInfo());
  } catch (err) {
    return {
      status: 'error',
      pid: -1,
      port: DEFAULT_PORT,
      password: '',
      startedAt: 0,
      error: err instanceof Error ? err.message : 'Nieznany błąd modułu natywnego',
      logPath: '',
      baseUrl: `http://127.0.0.1:${DEFAULT_PORT}`,
    };
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64Ascii(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const a = input.charCodeAt(i) & 0xff;
    const b = i + 1 < input.length ? input.charCodeAt(i + 1) & 0xff : undefined;
    const c = i + 2 < input.length ? input.charCodeAt(i + 2) & 0xff : undefined;
    out += B64[a >> 2];
    out += B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : B64[c & 63];
  }
  return out;
}

export function authHeader(password: string): string {
  return `Basic ${base64Ascii(`opencode:${password}`)}`;
}

/** GET /api/info on loopback — returns the engine version or null when not ready. */
export async function pingEngine(baseUrl: string, password: string, timeoutMs = 1500): Promise<{ version: string; pid: number } | null> {
  if (!password) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/info`, {
      headers: { Authorization: authHeader(password), Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { version?: string; pid?: number };
    if (!json.version) return null;
    return { version: json.version, pid: typeof json.pid === 'number' ? json.pid : -1 };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type EngineSnapshot = {
  status: EngineStatus;
  baseUrl: string;
  port: number;
  password: string;
  version?: string;
  pid?: number;
  error?: string;
  logPath?: string;
  startedAt?: number;
};

/** Merge native service state with a live HTTP health check. */
export async function probeEngine(): Promise<EngineSnapshot> {
  const info = getRuntimeInfo();
  if (info.status === 'running' && info.password) {
    const ping = await pingEngine(info.baseUrl, info.password);
    if (ping) {
      return {
        status: 'running',
        baseUrl: info.baseUrl,
        port: info.port,
        password: info.password,
        version: ping.version,
        pid: ping.pid > 0 ? ping.pid : info.pid,
        startedAt: info.startedAt,
        logPath: info.logPath,
      };
    }
  }
  const status: EngineStatus = info.status === 'running' ? 'starting' : info.status;
  return {
    status,
    baseUrl: info.baseUrl,
    port: info.port,
    password: info.password,
    error: info.error ?? undefined,
    logPath: info.logPath || undefined,
    startedAt: info.startedAt || undefined,
  };
}

export type StartOptions = {
  /** overall timeout for one port attempt */
  timeoutMs?: number;
  onProgress?: (snapshot: EngineSnapshot) => void;
};

/**
 * Starts the engine (if not already running) and waits until /api/info answers
 * with the captured password. Tries the next port when the engine fails to bind.
 * A process that is still starting (first boot on a slow device, whole-app restart)
 * is awaited instead of being killed and restarted in a loop.
 */
export async function startEngine(options: StartOptions = {}): Promise<EngineSnapshot> {
  const native = getNative();
  if (!native) throw new Error('Moduł natywny EVE nie jest dostępny w tej kompilacji.');
  const timeoutMs = options.timeoutMs ?? 120_000;

  // Already running and healthy?
  const current = await probeEngine();
  if (current.status === 'running') return current;

  /** Waits for /api/info on `port`; `alive` is true while the process is still starting. */
  const waitUntilReady = async (
    port: number,
    deadline: number,
    attemptStarted: number,
  ): Promise<{ snap: EngineSnapshot; alive: boolean }> => {
    let alive = false;
    while (Date.now() < deadline) {
      await sleep(300);
      const nativeInfo = getRuntimeInfo();
      if (nativeInfo.port !== port) continue;
      if (nativeInfo.status === 'error') return { snap: await probeEngine(), alive: false };
      if (nativeInfo.status === 'stopped') {
        // service ended without an error state (e.g. bind failure) → try next port
        if (Date.now() > attemptStarted + 1500) return { snap: await probeEngine(), alive: false };
        continue;
      }
      // native status is 'starting' or 'running' → the process is alive
      alive = true;
      if (nativeInfo.status === 'running' && nativeInfo.password) {
        const snap = await probeEngine();
        options.onProgress?.(snap);
        if (snap.status === 'running') return { snap, alive: true };
        // process is up but HTTP not answering yet → keep waiting
      }
    }
    return { snap: await probeEngine(), alive };
  };

  if (current.status === 'starting') {
    // An engine process is already starting (e.g. a previous slow attempt). Wait for it
    // rather than stopping it — a first start under translation can take well over a minute.
    const { snap, alive } = await waitUntilReady(current.port, Date.now() + timeoutMs, Date.now() - timeoutMs);
    if (snap.status === 'running') return snap;
    if (alive) throw new Error(snap.error || 'Silnik nie odpowiedział na 127.0.0.1 w wyznaczonym czasie.');
  } else if (current.status === 'error') {
    // Make sure a failed attempt is fully stopped before starting a new one.
    native.stopEngine();
    await sleep(600);
  }

  const startPort = current.port && (ENGINE_PORTS as readonly number[]).includes(current.port) ? current.port : DEFAULT_PORT;
  const candidates = ENGINE_PORTS.filter((p) => p >= startPort);
  let lastSnapshot: EngineSnapshot = current;

  for (const port of candidates) {
    const attemptStarted = Date.now();
    native.startEngine(port);
    const { snap, alive } = await waitUntilReady(port, attemptStarted + timeoutMs, attemptStarted);
    lastSnapshot = snap;
    if (snap.status === 'running') return snap;
    if (alive) break; // engine runs on this port but is slow — do not try another port or kill it
  }

  const final = await probeEngine();
  throw new Error(final.error || lastSnapshot.error || 'Silnik nie odpowiedział na 127.0.0.1 w wyznaczonym czasie.');
}

/** Stops the engine and waits briefly until the service reports it as stopped. */
export async function stopEngine(): Promise<void> {
  const native = getNative();
  if (!native) return;
  native.stopEngine();
  for (let i = 0; i < 20; i++) {
    await sleep(150);
    const info = getRuntimeInfo();
    if (info.status === 'stopped' || info.status === 'error') return;
  }
}

export async function restartEngine(options: StartOptions = {}): Promise<EngineSnapshot> {
  await stopEngine();
  return startEngine(options);
}

/** Converts a snapshot to the core EngineInfo shape. */
export function toEngineInfo(snap: EngineSnapshot): EngineInfo {
  return { status: snap.status, baseUrl: snap.baseUrl, port: snap.port, version: snap.version, pid: snap.pid, error: snap.error };
}

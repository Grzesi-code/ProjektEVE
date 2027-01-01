/**
 * EVE Fit — the first EVE plugin (MVP 0.1).
 *
 * The host (EVE app) discovers the plugin through `EVE_FIT_MANIFEST` (pure
 * data, importable without React Native) and loads the implementation lazily
 * via `createPlugin`. Everything the plugin stores lives in its own SQLite
 * database and private document dir; uninstall wipes both.
 */
export { EVE_FIT_MANIFEST, EVE_FIT_PERMISSION_LABELS } from './manifest';
export { createEveFitPlugin } from './plugin';

import { createEveFitPlugin } from './plugin';
import type { EvePluginModule } from '@eve/plugin-sdk';

/** Host loader entry point (EvePluginModule shape). */
export const eveFitModule: EvePluginModule = {
  createPlugin: createEveFitPlugin,
};
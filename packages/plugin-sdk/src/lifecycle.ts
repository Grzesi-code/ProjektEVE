/**
 * Plugin lifecycle contract.
 *
 * States: install → consent (host shows permissions) → activate → [deactivate] → uninstall.
 * A plugin module is loaded lazily by the host; nothing of it runs before
 * `activate` is called, and a deactivated plugin holds no resources.
 */
import type { ComponentType } from 'react';
import type { PluginHost } from './host';
import type { PluginManifest } from './manifest';

/** What the host renders for the plugin (tab screen and optional chat entry). */
export type PluginActivation = {
  /** Bottom-navigation tab screen; rendered only while the plugin is enabled. */
  TabScreen?: ComponentType<{ host: PluginHost }>;
};

/**
 * One plugin instance. `createPlugin` is the module entry point: the host
 * dynamically imports the plugin package and calls it once per activation.
 */
export type EvePlugin = {
  manifest: PluginManifest;
  /** Called after install consent; the plugin may open its database and cache. */
  activate(host: PluginHost): Promise<PluginActivation> | PluginActivation;
  /** Called on disable or before uninstall; the plugin must release resources. */
  deactivate?(): Promise<void> | void;
  /** Called on uninstall after `deactivate`; the plugin must delete its data. */
  uninstall?(host: PluginHost): Promise<void> | void;
};

/** Module shape a plugin package exports for the host loader. */
export type EvePluginModule = {
  createPlugin(): EvePlugin;
};
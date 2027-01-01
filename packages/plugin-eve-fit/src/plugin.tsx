/**
 * EVE Fit plugin instance: lifecycle (activate/deactivate/uninstall) and the
 * tab screen wiring. The host loads this module lazily; nothing runs before
 * `activate` is called after the install consent.
 */
import type { EvePlugin, PluginActivation, PluginHost } from '@eve/plugin-sdk';
import { EVE_FIT_MANIFEST } from './manifest';
import {
  closeFitDatabase,
  deleteFitDatabase,
  listPlans,
  openFitDatabase,
  savePlan,
  type FitDb,
} from './data/database';
import { builtInPlans } from './data/seedPlans';
import { deleteAllPhotos } from './data/photos';
import { FitScreen } from './ui/FitScreen';

export function createEveFitPlugin(): EvePlugin {
  let db: FitDb | null = null;

  return {
    manifest: EVE_FIT_MANIFEST,

    async activate(host: PluginHost): Promise<PluginActivation> {
      db = await openFitDatabase();
      // Seed built-in plans once (fresh install or after a data-only cleanup).
      const existing = await listPlans(db);
      if (existing.length === 0) {
        for (const plan of builtInPlans()) await savePlan(db, plan);
      }
      return {
        TabScreen: function EveFitTab() {
          // The database can close underneath a still-mounted screen (disable or
          // uninstall race); render nothing until the host unmounts this route.
          const database = db;
          if (!database) return null;
          return <FitScreen host={host} db={database} />;
        },
      };
    },

    async deactivate(): Promise<void> {
      await closeFitDatabase();
      db = null;
    },

    async uninstall(host: PluginHost): Promise<void> {
      await closeFitDatabase();
      db = null;
      deleteAllPhotos();
      await deleteFitDatabase();
      await host.storage.clear();
    },
  };
}
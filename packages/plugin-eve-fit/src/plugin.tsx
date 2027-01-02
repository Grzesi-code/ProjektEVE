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
  getMealPlan,
  listPlans,
  openFitDatabase,
  savePlan,
  type FitDb,
} from './data/database';
import { builtInPlans } from './data/seedPlans';
import { deleteAllPhotos } from './data/photos';
import { clearMealSchedule, syncMealSchedule } from './data/mealSchedule';
import { clearCoachSchedule, syncCoachSchedule } from './data/coachSchedule';
import { rolloverCoachPlan } from './data/coach';
import { applyWidgetActions } from './data/fitWidget';
import { FitScreen } from './ui/FitScreen';

export function createEveFitPlugin(): EvePlugin {
  let db: FitDb | null = null;
  let activeHost: PluginHost | null = null;

  return {
    manifest: EVE_FIT_MANIFEST,

    async activate(host: PluginHost): Promise<PluginActivation> {
      db = await openFitDatabase();
      activeHost = host;
      // Seed built-in plans once (fresh install or after a data-only cleanup).
      const existing = await listPlans(db);
      if (existing.length === 0) {
        for (const plan of builtInPlans()) await savePlan(db, plan);
      }
      // Drain widget quick actions (water) first, then extend the reminder window
      // and refresh both widgets with the saved meal plan.
      try {
        const now = Date.now();
        await applyWidgetActions(host, db);
        const coach = await rolloverCoachPlan(db, now);
        await syncMealSchedule(host, db, await getMealPlan(db), now);
        if (coach) await syncCoachSchedule(host, db, coach, now);
      } catch {
        // schedule/widget sync is best effort and must never block activation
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
      if (db && activeHost) {
        try {
          await clearCoachSchedule(activeHost, db);
          await clearMealSchedule(activeHost, db);
        } catch {
          // best effort
        }
      }
      activeHost = null;
      await closeFitDatabase();
      db = null;
    },

    async uninstall(host: PluginHost): Promise<void> {
      if (db) {
        try {
          await clearCoachSchedule(host, db);
          await clearMealSchedule(host, db);
        } catch {
          // best effort
        }
      }
      activeHost = null;
      await closeFitDatabase();
      db = null;
      deleteAllPhotos();
      await deleteFitDatabase();
      await host.storage.clear();
    },
  };
}
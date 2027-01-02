package dev.eve.runtime

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject

/**
 * Handles interactive widget buttons that do not need to open the app.
 * The water button updates the widget immediately and queues an action that
 * EVE Fit drains on its next activation or resume, so widget taps are never
 * lost while the app is closed. It also refreshes the ongoing progress
 * notification and the EVE Coach widget. The coach "Zjedzone" button queues a
 * `coach-meal-done` action with the planned meal id and marks the snapshot as
 * logged so the widget does not offer the same meal twice.
 */
class EveWidgetActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_WATER = "dev.eve.runtime.action.WIDGET_WATER"
    const val ACTION_COACH_MEAL_DONE = "dev.eve.runtime.action.COACH_MEAL_DONE"
    const val EXTRA_AMOUNT = "amount"
    const val EXTRA_PAYLOAD = "payload"
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_WATER -> {
        val amount = intent.getIntExtra(EXTRA_AMOUNT, 250)
        EveFitWidget.applyWater(context, amount)
        EveNotifier.bumpProgressWater(context, amount)
        EveWidget.updateAll(context)
        EveCoachWidget.updateAll(context)
      }

      ACTION_COACH_MEAL_DONE -> {
        val mealId = intent.getStringExtra(EXTRA_PAYLOAD) ?: return
        if (mealId.isBlank()) return
        val prefs = context.getSharedPreferences(EveFitWidget.PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(EveFitWidget.KEY_COACH, null)
        if (raw != null) {
          try {
            val coach = JSONObject(raw)
            if (coach.optString("nextMealId", "") == mealId) {
              coach.remove("nextMealId")
              coach.put("nextAction", JSONObject().put("time", "").put("title", "Posiłek zapisany w dzienniku"))
              prefs.edit().putString(EveFitWidget.KEY_COACH, coach.toString()).apply()
            }
          } catch (_: Throwable) {
            // ignore malformed snapshot; JS will refresh it
          }
        }
        EveFitWidget.queueAction(context, "coach-meal-done", null, null, mealId)
        EveCoachWidget.updateAll(context)
      }
    }
  }
}

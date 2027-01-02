package dev.eve.runtime

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles interactive widget buttons that do not need to open the app.
 * The water button updates the widget immediately and queues an action that
 * EVE Fit drains on its next activation or resume, so widget taps are never
 * lost while the app is closed.
 */
class EveWidgetActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_WATER = "dev.eve.runtime.action.WIDGET_WATER"
    const val EXTRA_AMOUNT = "amount"
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_WATER) {
      val amount = intent.getIntExtra(EXTRA_AMOUNT, 250)
      EveFitWidget.applyWater(context, amount)
      EveWidget.updateAll(context)
    }
  }
}

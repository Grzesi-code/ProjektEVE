package dev.eve.runtime

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles action buttons on posted local notifications.
 *  - `snooze` re-arms the reminder after its snooze delay,
 *  - `water` adds 250 ml to the widget snapshots and queues a water action for the plugin,
 *  - `custom` queues a typed action (with reminder id + payload) drained by the plugin host.
 */
class NotificationActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_NOTIFICATION_ACTION = "dev.eve.runtime.action.NOTIFICATION_ACTION"
    const val EXTRA_ACTION = "action"
    const val EXTRA_ACTION_KIND = "kind"
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_NOTIFICATION_ACTION) return
    val id = intent.getStringExtra(EveNotifier.EXTRA_ID) ?: return
    val action = intent.getStringExtra(EXTRA_ACTION) ?: ""
    val kind = intent.getStringExtra(EXTRA_ACTION_KIND) ?: "custom"
    val payload = intent.getStringExtra(EveNotifier.EXTRA_PAYLOAD) ?: ""
    val record = EveNotifier.findById(context, id)
    val now = System.currentTimeMillis()

    when (kind) {
      "snooze" -> {
        val base = record ?: return
        val delayMin = base.snoozeMinutes.coerceIn(1, 180)
        val next = base.copy(at = now + delayMin * 60_000L)
        EveNotifier.dismissNotification(context, id)
        EveNotifier.clearPosted(context, id)
        EveNotifier.upsertReminder(context, next)
      }

      "water" -> {
        val amount = 250
        EveFitWidget.applyWater(context, amount, id)
        EveNotifier.bumpProgressWater(context, amount)
        EveWidget.updateAll(context)
        EveCoachWidget.updateAll(context)
        EveNotifier.dismissNotification(context, id)
        EveNotifier.clearPosted(context, id)
      }

      else -> {
        val type = action.ifEmpty { "notification" }
        val effectivePayload = payload.ifEmpty { record?.payload ?: "" }
        EveFitWidget.queueAction(context, type, null, id, effectivePayload, now)
        EveNotifier.dismissNotification(context, id)
        EveNotifier.clearPosted(context, id)
      }
    }
  }
}

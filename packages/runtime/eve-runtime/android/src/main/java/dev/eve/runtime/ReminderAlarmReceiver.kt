package dev.eve.runtime

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Fires scheduled reminder notifications (AlarmManager PendingIntent) and re-arms them after a
 * device reboot — alarms do not survive reboots, the pending mirror in SharedPreferences does.
 */
class ReminderAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      "android.intent.action.LOCKED_BOOT_COMPLETED",
      -> EveNotifier.rescheduleAll(context)

      EveNotifier.ACTION_ALARM -> {
        val id = intent.getStringExtra(EveNotifier.EXTRA_ID) ?: return
        val record = EveNotifier.findById(context, id) ?: return
        EveNotifier.postReminder(context, record)
        // Fired reminders leave the native mirror; history lives in the JS layer (AsyncStorage).
        EveNotifier.removeFired(context, id)
      }
    }
  }
}
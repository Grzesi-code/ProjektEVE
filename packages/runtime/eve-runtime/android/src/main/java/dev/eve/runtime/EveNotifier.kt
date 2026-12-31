package dev.eve.runtime

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local notifications for EVE: no push relay, no server, no telemetry — everything is scheduled
 * and posted on the phone.
 *
 * Categories (channels) are designed for extension; currently used:
 *  - `reminder` — task reminders extracted from chat answers (AlarmManager + broadcast receiver,
 *    rescheduled after reboot from a local JSON mirror in SharedPreferences),
 *  - `update`   — "new app version" notices (posted immediately),
 * future categories (`chat`, `engine`) reuse the same channel map and `postNow`.
 *
 * The JS layer (AsyncStorage) is the source of truth for reminder history; the native mirror
 * holds only PENDING reminders, because alarms do not survive reboots and must be restorable.
 */
object EveNotifier {
  private const val PREFS = "eve.notifications"
  private const val KEY_PENDING = "pending"

  const val ACTION_ALARM = "dev.eve.runtime.ALARM_REMINDER"
  const val EXTRA_ID = "id"

  const val CHANNEL_REMINDER = "eve.reminders"
  const val CHANNEL_UPDATE = "eve.updates"
  const val CHANNEL_CHAT = "eve.chat"
  const val CHANNEL_ENGINE = "eve.engine"

  data class ReminderRecord(
    val id: String,
    val title: String,
    val body: String,
    val at: Long,
    val deepLink: String?,
  )

  private fun channelId(category: String): String =
    when (category) {
      "update" -> CHANNEL_UPDATE
      "chat" -> CHANNEL_CHAT
      "engine" -> CHANNEL_ENGINE
      else -> CHANNEL_REMINDER
    }

  private fun channelLabel(category: String): String =
    when (channelId(category)) {
      CHANNEL_UPDATE -> "Aktualizacje EVE"
      CHANNEL_CHAT -> "Rozmowy EVE"
      CHANNEL_ENGINE -> "Silnik EVE"
      else -> "Przypomnienia EVE"
    }

  fun ensureChannel(context: Context, category: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val id = channelId(category)
    if (manager.getNotificationChannel(id) != null) return
    val importance =
      if (category == "update" || category == "chat") NotificationManager.IMPORTANCE_DEFAULT
      else NotificationManager.IMPORTANCE_HIGH
    manager.createNotificationChannel(NotificationChannel(id, channelLabel(category), importance))
  }

  fun areEnabled(context: Context): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled()

  private fun smallIcon(context: Context): Int {
    // The module ships its own simple vector; fall back to the launcher icon if missing.
    val own = context.resources.getIdentifier("eve_notification_icon", "drawable", context.packageName)
    return if (own != 0) own else context.applicationInfo.icon
  }

  private fun contentIntent(context: Context, deepLink: String?): PendingIntent {
    val uri = if (!deepLink.isNullOrBlank()) Uri.parse(deepLink) else Uri.parse("eve://")
    val intent = Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context,
      uri.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Posts an immediate notification for any category. Returns false when permission is missing. */
  fun postNow(context: Context, category: String, title: String, body: String, deepLink: String?): Boolean {
    if (!areEnabled(context)) return false
    ensureChannel(context, category)
    val builder =
      NotificationCompat.Builder(context, channelId(category))
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setAutoCancel(true)
        .setContentIntent(contentIntent(context, deepLink))
    if (category == "reminder") {
      builder.setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH)
    } else {
      builder.setPriority(NotificationCompat.PRIORITY_DEFAULT)
    }
    return try {
      NotificationManagerCompat.from(context).notify(kotlin.math.abs((title + body).hashCode()), builder.build())
      true
    } catch (_: SecurityException) {
      false
    }
  }

  /* ---------------------------------- reminders ---------------------------------- */

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun readPending(context: Context): List<ReminderRecord> {
    val raw = prefs(context).getString(KEY_PENDING, "[]") ?: "[]"
    val out = ArrayList<ReminderRecord>()
    try {
      val array = JSONArray(raw)
      for (i in 0 until array.length()) {
        val o = array.optJSONObject(i) ?: continue
        val id = o.optString("id", "")
        if (id.isEmpty()) continue
        out.add(
          ReminderRecord(
            id = id,
            title = o.optString("title", ""),
            body = o.optString("body", ""),
            at = o.optLong("at", 0L),
            deepLink = o.optString("deepLink", "").ifEmpty { null },
          ),
        )
      }
    } catch (_: Throwable) {
      // corrupted mirror — treat as empty; JS resyncs on next launch
    }
    return out
  }

  private fun writePending(context: Context, records: List<ReminderRecord>) {
    val array = JSONArray()
    for (r in records) {
      array.put(
        JSONObject()
          .put("id", r.id)
          .put("title", r.title)
          .put("body", r.body)
          .put("at", r.at)
          .put("deepLink", r.deepLink ?: ""),
      )
    }
    prefs(context).edit().putString(KEY_PENDING, array.toString()).apply()
  }

  fun findById(context: Context, id: String): ReminderRecord? = readPending(context).firstOrNull { it.id == id }

  private fun alarmIntent(context: Context, id: String): PendingIntent {
    val intent = Intent(context, ReminderAlarmReceiver::class.java).apply {
      action = ACTION_ALARM
      putExtra(EXTRA_ID, id)
    }
    return PendingIntent.getBroadcast(
      context,
      id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Registers the alarm for one reminder; exact when allowed, inexact otherwise. */
  fun armAlarm(context: Context, record: ReminderRecord) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pending = alarmIntent(context, record.id)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, record.at, pending)
      } else {
        @Suppress("DEPRECATION")
        manager.setExact(AlarmManager.RTC_WAKEUP, record.at, pending)
      }
    } catch (_: SecurityException) {
      // No SCHEDULE_EXACT_ALARM permission — inexact alarm; Android may shift delivery slightly.
      manager.set(AlarmManager.RTC_WAKEUP, record.at, pending)
    }
  }

  fun disarmAlarm(context: Context, id: String) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    manager.cancel(alarmIntent(context, id))
  }

  /** Replaces the pending mirror from JS (source of truth) and re-arms future alarms. */
  fun syncReminders(context: Context, json: String): Boolean {
    val array = JSONArray(json)
    val records = ArrayList<ReminderRecord>()
    val now = System.currentTimeMillis()
    for (i in 0 until array.length()) {
      val o = array.optJSONObject(i) ?: continue
      val id = o.optString("id", "")
      if (id.isEmpty()) continue
      val record =
        ReminderRecord(
          id = id,
          title = o.optString("title", ""),
          body = o.optString("body", ""),
          at = o.optLong("at", 0L),
          deepLink = o.optString("deepLink", "").ifEmpty { null },
        )
      if (record.at > now) {
        records.add(record)
        armAlarm(context, record)
      }
    }
    writePending(context, records)
    return true
  }

  /** Cancels one reminder (alarm + mirror entry). */
  fun cancelReminder(context: Context, id: String): Boolean {
    val remaining = readPending(context).filterNot { it.id == id }
    writePending(context, remaining)
    disarmAlarm(context, id)
    return true
  }

  /** Adds or replaces one pending reminder; past timestamps are not armed. */
  fun upsertReminder(context: Context, record: ReminderRecord): Boolean {
    val others = readPending(context).filterNot { it.id == record.id }
    if (record.at > System.currentTimeMillis()) {
      writePending(context, others + record)
      armAlarm(context, record)
    } else {
      writePending(context, others)
      disarmAlarm(context, record.id)
    }
    return true
  }

  /** Current pending reminders as a JSON array string. */
  fun listReminders(context: Context): String {
    val array = JSONArray()
    for (r in readPending(context)) {
      array.put(
        JSONObject()
          .put("id", r.id)
          .put("title", r.title)
          .put("body", r.body)
          .put("at", r.at)
          .put("deepLink", r.deepLink ?: ""),
      )
    }
    return array.toString()
  }

  /** After reboot alarms are gone: re-arm everything still in the future. */
  fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    for (r in readPending(context)) {
      if (r.at > now) armAlarm(context, r)
    }
  }

  /** Removes a fired reminder from the mirror (history lives in the JS layer). */
  fun removeFired(context: Context, id: String) {
    writePending(context, readPending(context).filterNot { it.id == id })
  }

  /** Posts the notification for a fired alarm. */
  fun postReminder(context: Context, record: ReminderRecord) {
    postNow(context, "reminder", record.title, record.body, record.deepLink)
  }
}
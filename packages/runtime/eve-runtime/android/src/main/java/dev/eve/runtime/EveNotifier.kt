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
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Local notifications for EVE: no push relay, no server, no telemetry - everything is scheduled
 * and posted on the phone.
 *
 * Categories (channels):
 *  - `reminder` - task reminders extracted from chat answers (AlarmManager + broadcast receiver,
 *    rescheduled after reboot from a local JSON mirror in SharedPreferences),
 *  - `coach`    - EVE Fit coach reminders (meals, training, water, day summary) with action buttons,
 *  - `progress` - optional ongoing daily progress notification (kcal + water + next action),
 *  - `update`   - "new app version" notices (posted immediately),
 *  - `chat` / `engine` reuse the same channel map and `postNow`.
 *
 * Action buttons:
 *  - `snooze` is handled natively (re-arms the same reminder after `snoozeMinutes`),
 *  - `water` adds 250 ml to the widget snapshot and queues a water action for the plugin,
 *  - `custom` queues an action (type, reminder id, payload) that the plugin drains on its next
 *    activation or when its screen resumes.
 *
 * The JS layer (AsyncStorage) is the source of truth for reminder history; the native mirror
 * holds only PENDING reminders, because alarms do not survive reboots and must be restorable.
 * Fired reminder records are kept in a short-lived POSTED map until the user acts on the
 * notification (tap / action button / dismiss).
 */
object EveNotifier {
  private const val PREFS = "eve.notifications"
  private const val KEY_PENDING = "pending"
  private const val KEY_POSTED = "posted"
  private const val KEY_PROGRESS = "progress"
  private const val PROGRESS_ID = 0x45564546

  const val ACTION_ALARM = "dev.eve.runtime.ALARM_REMINDER"
  const val EXTRA_ID = "id"
  const val EXTRA_PAYLOAD = "payload"
  const val EXTRA_ACTION = "action"
  const val EXTRA_ACTION_KIND = "kind"

  const val CHANNEL_REMINDER = "eve.reminders"
  const val CHANNEL_COACH = "eve.coach"
  const val CHANNEL_PROGRESS = "eve.progress"
  const val CHANNEL_UPDATE = "eve.updates"
  const val CHANNEL_CHAT = "eve.chat"
  const val CHANNEL_ENGINE = "eve.engine"

  data class ReminderAction(
    val action: String,
    val label: String,
    val kind: String,
  )

  data class ReminderRecord(
    val id: String,
    val title: String,
    val body: String,
    val at: Long,
    val deepLink: String?,
    val category: String = "reminder",
    val payload: String? = null,
    val actions: List<ReminderAction> = emptyList(),
    val snoozeMinutes: Int = 15,
  )

  private fun channelId(category: String): String =
    when (category) {
      "update" -> CHANNEL_UPDATE
      "chat" -> CHANNEL_CHAT
      "engine" -> CHANNEL_ENGINE
      "coach" -> CHANNEL_COACH
      "progress" -> CHANNEL_PROGRESS
      else -> CHANNEL_REMINDER
    }

  private fun channelLabel(category: String): String =
    when (channelId(category)) {
      CHANNEL_UPDATE -> "Aktualizacje EVE"
      CHANNEL_CHAT -> "Rozmowy EVE"
      CHANNEL_ENGINE -> "Silnik EVE"
      CHANNEL_COACH -> "Trener EVE"
      CHANNEL_PROGRESS -> "Postęp dnia EVE Fit"
      else -> "Przypomnienia EVE"
    }

  fun ensureChannel(context: Context, category: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val id = channelId(category)
    if (manager.getNotificationChannel(id) != null) return
    val importance =
      when {
        category == "progress" -> NotificationManager.IMPORTANCE_LOW
        category == "update" || category == "chat" -> NotificationManager.IMPORTANCE_DEFAULT
        else -> NotificationManager.IMPORTANCE_HIGH
      }
    manager.createNotificationChannel(NotificationChannel(id, channelLabel(category), importance))
  }

  fun areEnabled(context: Context): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled()

  private fun notificationId(id: String): Int = id.hashCode() and 0x7fffffff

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
    if (category == "reminder" || category == "coach") {
      builder.setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH)
    } else {
      builder.setPriority(NotificationCompat.PRIORITY_DEFAULT)
    }
    return try {
      NotificationManagerCompat.from(context).notify(notificationId(title + body), builder.build())
      true
    } catch (_: SecurityException) {
      false
    }
  }

  /* ---------------------------------- records ---------------------------------- */

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun parseRecord(o: JSONObject): ReminderRecord? {
    val id = o.optString("id", "")
    if (id.isEmpty()) return null
    val actions = ArrayList<ReminderAction>()
    val rawActions = o.optJSONArray("actions")
    if (rawActions != null) {
      for (i in 0 until rawActions.length()) {
        val a = rawActions.optJSONObject(i) ?: continue
        val action = a.optString("action", "")
        val label = a.optString("label", "")
        if (action.isEmpty() || label.isEmpty()) continue
        val kind = a.optString("kind", "custom").let {
          if (it == "snooze" || it == "water" || it == "custom") it else "custom"
        }
        actions.add(ReminderAction(action, label, kind))
      }
    }
    val category = o.optString("category", "reminder").let {
      if (it == "coach" || it == "reminder") it else "reminder"
    }
    return ReminderRecord(
      id = id,
      title = o.optString("title", ""),
      body = o.optString("body", ""),
      at = o.optLong("at", 0L),
      deepLink = o.optString("deepLink", "").ifEmpty { null },
      category = category,
      payload = o.optString("payload", "").ifEmpty { null },
      actions = actions,
      snoozeMinutes = o.optInt("snoozeMinutes", 15).coerceIn(1, 180),
    )
  }

  private fun recordJson(r: ReminderRecord): JSONObject {
    val actions = JSONArray()
    for (a in r.actions) {
      actions.put(JSONObject().put("action", a.action).put("label", a.label).put("kind", a.kind))
    }
    return JSONObject()
      .put("id", r.id)
      .put("title", r.title)
      .put("body", r.body)
      .put("at", r.at)
      .put("deepLink", r.deepLink ?: "")
      .put("category", r.category)
      .put("payload", r.payload ?: "")
      .put("actions", actions)
      .put("snoozeMinutes", r.snoozeMinutes)
  }

  private fun parseList(raw: String?): List<ReminderRecord> {
    val out = ArrayList<ReminderRecord>()
    try {
      val array = JSONArray(raw ?: "[]")
      for (i in 0 until array.length()) {
        val o = array.optJSONObject(i) ?: continue
        parseRecord(o)?.let { out.add(it) }
      }
    } catch (_: Throwable) {
      // corrupted mirror - treat as empty; JS resyncs on next launch
    }
    return out
  }

  private fun writeList(context: Context, key: String, records: List<ReminderRecord>) {
    val array = JSONArray()
    for (r in records) array.put(recordJson(r))
    prefs(context).edit().putString(key, array.toString()).apply()
  }

  fun readPending(context: Context): List<ReminderRecord> = parseList(prefs(context).getString(KEY_PENDING, "[]"))

  private fun readPosted(context: Context): Map<String, ReminderRecord> {
    val out = LinkedHashMap<String, ReminderRecord>()
    try {
      val obj = JSONObject(prefs(context).getString(KEY_POSTED, "{}") ?: "{}")
      val now = System.currentTimeMillis()
      val keys = obj.keys()
      while (keys.hasNext()) {
        val key = keys.next()
        val record = obj.optJSONObject(key)?.let { parseRecord(it) } ?: continue
        if (record.at < now - 24 * 3600_000L) continue
        out[key] = record
      }
    } catch (_: Throwable) {
      // empty
    }
    return out
  }

  private fun writePosted(context: Context, records: Map<String, ReminderRecord>) {
    val obj = JSONObject()
    for ((key, record) in records) obj.put(key, recordJson(record))
    prefs(context).edit().putString(KEY_POSTED, obj.toString()).apply()
  }

  private fun findRecord(context: Context, id: String): ReminderRecord? =
    readPending(context).firstOrNull { it.id == id } ?: readPosted(context)[id]

  fun findById(context: Context, id: String): ReminderRecord? = findRecord(context, id)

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
      // No SCHEDULE_EXACT_ALARM permission - inexact alarm; Android may shift delivery slightly.
      manager.set(AlarmManager.RTC_WAKEUP, record.at, pending)
    }
  }

  fun disarmAlarm(context: Context, id: String) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    manager.cancel(alarmIntent(context, id))
  }

  /** Replaces the pending mirror from JS (source of truth) and re-arms future alarms. */
  fun syncReminders(context: Context, json: String): Boolean {
    val records = parseList(json)
    val now = System.currentTimeMillis()
    val previousIds = readPending(context).map { it.id }.toSet()
    val pending = ArrayList<ReminderRecord>()
    val nextIds = HashSet<String>()
    for (record in records) {
      if (record.at > now) {
        pending.add(record)
        nextIds.add(record.id)
        armAlarm(context, record)
      }
    }
    for (oldId in previousIds) {
      if (!nextIds.contains(oldId)) disarmAlarm(context, oldId)
    }
    writeList(context, KEY_PENDING, pending)
    return true
  }

  /** Cancels one reminder (alarm + mirror entry + posted copy). */
  fun cancelReminder(context: Context, id: String): Boolean {
    writeList(context, KEY_PENDING, readPending(context).filterNot { it.id == id })
    val posted = readPosted(context).toMutableMap()
    posted.remove(id)
    writePosted(context, posted)
    disarmAlarm(context, id)
    return true
  }

  /** Adds or replaces one pending reminder; past timestamps are not armed. */
  fun upsertReminder(context: Context, record: ReminderRecord): Boolean {
    val others = readPending(context).filterNot { it.id == record.id }
    if (record.at > System.currentTimeMillis()) {
      writeList(context, KEY_PENDING, others + record)
      armAlarm(context, record)
    } else {
      writeList(context, KEY_PENDING, others)
      disarmAlarm(context, record.id)
    }
    return true
  }

  /** Current pending reminders as a JSON array string. */
  fun listReminders(context: Context): String {
    val array = JSONArray()
    for (r in readPending(context)) array.put(recordJson(r))
    return array.toString()
  }

  /** After reboot alarms are gone: re-arm everything still in the future. */
  fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    for (r in readPending(context)) {
      if (r.at > now) armAlarm(context, r)
    }
  }

  /** Removes a fired reminder from the pending mirror (the posted copy keeps actions working). */
  fun removeFired(context: Context, id: String) {
    writeList(context, KEY_PENDING, readPending(context).filterNot { it.id == id })
  }

  /** Posts the notification for a fired alarm, including action buttons. */
  fun postReminder(context: Context, record: ReminderRecord) {
    val posted = readPosted(context).toMutableMap()
    posted[record.id] = record.copy(at = System.currentTimeMillis())
    writePosted(context, posted)
    if (!areEnabled(context)) return
    ensureChannel(context, record.category)
    val builder =
      NotificationCompat.Builder(context, channelId(record.category))
        .setSmallIcon(smallIcon(context))
        .setContentTitle(record.title)
        .setContentText(record.body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(record.body))
        .setAutoCancel(true)
        .setContentIntent(contentIntent(context, record.deepLink))
        .setCategory(NotificationCompat.CATEGORY_REMINDER)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
    for (action in record.actions.take(3)) {
      val intent = Intent(context, NotificationActionReceiver::class.java)
        .setAction(NotificationActionReceiver.ACTION_NOTIFICATION_ACTION)
        .putExtra(EXTRA_ID, record.id)
        .putExtra(EXTRA_ACTION, action.action)
        .putExtra(EXTRA_ACTION_KIND, action.kind)
        .putExtra(EXTRA_PAYLOAD, record.payload ?: "")
      val pending = PendingIntent.getBroadcast(
        context,
        (record.id + action.action).hashCode(),
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      builder.addAction(0, action.label, pending)
    }
    try {
      NotificationManagerCompat.from(context).notify(notificationId(record.id), builder.build())
    } catch (_: SecurityException) {
      // permission revoked between check and post
    }
  }

  fun clearPosted(context: Context, id: String) {
    val posted = readPosted(context).toMutableMap()
    posted.remove(id)
    writePosted(context, posted)
  }

  fun dismissNotification(context: Context, id: String) {
    try {
      NotificationManagerCompat.from(context).cancel(notificationId(id))
    } catch (_: Throwable) {
      // ignore
    }
  }

  /* ------------------------------- progress card ------------------------------- */

  private fun renderProgress(context: Context, data: JSONObject) {
    if (!areEnabled(context)) return
    ensureChannel(context, "progress")
    val title = data.optString("title", "EVE Fit - postęp dnia")
    val kcalEaten = data.optDouble("kcalEaten", 0.0).roundToInt().coerceAtLeast(0)
    val kcalGoal = data.optDouble("kcalGoal", 0.0).roundToInt().coerceAtLeast(0)
    val waterMl = data.optDouble("waterMl", 0.0).roundToInt().coerceAtLeast(0)
    val waterGoalMl = data.optDouble("waterGoalMl", 0.0).roundToInt().coerceAtLeast(0)
    val nextText = data.optString("nextText", "")
    val fallbackBody = data.optString("body", "")
    val locale = Locale.forLanguageTag("pl-PL")
    val kcalText = if (kcalGoal > 0) "$kcalEaten/$kcalGoal kcal" else "$kcalEaten kcal"
    val waterText =
      if (waterGoalMl > 0) String.format(
        locale,
        "woda %.2f / %.2f l",
        waterMl / 1000.0,
        waterGoalMl / 1000.0,
      )
      else String.format(locale, "woda %.2f l", waterMl / 1000.0)
    val body = if (kcalGoal > 0) {
      listOf(kcalText, waterText, nextText).filter { it.isNotBlank() }.joinToString("  ·  ")
    } else {
      if (fallbackBody.isNotBlank()) fallbackBody else listOf(waterText, nextText).filter { it.isNotBlank() }.joinToString("  ·  ")
    }
    val builder =
      NotificationCompat.Builder(context, channelId("progress"))
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setContentIntent(contentIntent(context, data.optString("deepLink", "eve://fit").ifEmpty { "eve://fit" }))
    if (kcalGoal > 0) {
      val ratio = (kcalEaten * 1000 / kcalGoal).coerceIn(0, 1000)
      builder.setProgress(1000, ratio, false)
    }
    val waterIntent = Intent(context, EveWidgetActionReceiver::class.java)
      .setAction(EveWidgetActionReceiver.ACTION_WATER)
      .putExtra(EveWidgetActionReceiver.EXTRA_AMOUNT, 250)
    val waterPending = PendingIntent.getBroadcast(
      context,
      202,
      waterIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    builder.addAction(0, "+250 ml", waterPending)
    try {
      NotificationManagerCompat.from(context).notify(PROGRESS_ID, builder.build())
    } catch (_: SecurityException) {
      // ignore
    }
  }

  /** Stores (or clears, when json is null/empty) the ongoing progress notification. */
  fun updateProgress(context: Context, json: String): Boolean {
    val prefs = prefs(context)
    if (json.isEmpty() || json == "null") {
      prefs.edit().remove(KEY_PROGRESS).apply()
      try {
        NotificationManagerCompat.from(context).cancel(PROGRESS_ID)
      } catch (_: Throwable) {
        // ignore
      }
      return true
    }
    val data = try {
      JSONObject(json)
    } catch (_: Throwable) {
      return false
    }
    prefs.edit().putString(KEY_PROGRESS, data.toString()).apply()
    renderProgress(context, data)
    return true
  }

  /** Water quick action from the progress notification: bumps the counter and re-renders. */
  fun bumpProgressWater(context: Context, amount: Int) {
    val raw = prefs(context).getString(KEY_PROGRESS, null) ?: return
    val data = try {
      JSONObject(raw)
    } catch (_: Throwable) {
      return
    }
    val delta = amount.coerceIn(50, 2000)
    val nextWater = (data.optDouble("waterMl", 0.0).roundToInt() + delta).coerceIn(0, 15000)
    data.put("waterMl", nextWater)
    prefs(context).edit().putString(KEY_PROGRESS, data.toString()).apply()
    renderProgress(context, data)
  }
}

package dev.eve.runtime

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * EVE Fit dashboard widget (4x3, Nothing style): daily calories, macros, water,
 * weight, next planned meal, coach focus/next action and quick buttons. The JS
 * layer pushes a compact snapshot through `updateFitWidget`; the last payload
 * lives in SharedPreferences so the provider can rebuild RemoteViews without JS
 * (reboot, resize, updates). Snapshots from an earlier day render the empty
 * state instead of stale numbers until JS refreshes them.
 *
 * The water button is handled natively by [EveWidgetActionReceiver]: it bumps the
 * displayed counter immediately and queues an action that the plugin drains on
 * its next activation or when the Fit screen resumes.
 */
object EveFitWidget {
  const val PREFS = "eve.widget"
  const val KEY_FIT = "fit"
  const val KEY_COACH = "coach"
  const val KEY_ACTIONS = "actions"
  const val MAX_ACTIONS = 100

  fun save(context: Context, json: String): Boolean {
    val payload = try {
      if (json == "null") null else JSONObject(json)
    } catch (_: Throwable) {
      return false
    }
    val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    if (payload == null) editor.remove(KEY_FIT) else editor.putString(KEY_FIT, payload.toString())
    editor.apply()
    updateAll(context)
    return true
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val ids = manager.getAppWidgetIds(ComponentName(context, EveFitWidgetProvider::class.java))
    if (ids.isEmpty()) return
    val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_FIT, null)
    for (id in ids) {
      manager.updateAppWidget(id, build(context, json))
    }
  }

  private fun openAppIntent(context: Context, deepLink: String = "eve://fit"): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context,
      200,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun waterIntent(context: Context, amount: Int): PendingIntent {
    val intent = Intent(context, EveWidgetActionReceiver::class.java)
      .setAction(EveWidgetActionReceiver.ACTION_WATER)
      .putExtra(EveWidgetActionReceiver.EXTRA_AMOUNT, amount)
    return PendingIntent.getBroadcast(
      context,
      201,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun formatInt(value: Int): String = NumberFormat.getIntegerInstance(Locale.forLanguageTag("pl-PL")).format(value)

  private fun formatLiters(ml: Int): String =
    String.format(Locale.forLanguageTag("pl-PL"), "%.2f l", ml / 1000.0)

  private fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  private fun build(context: Context, json: String?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.eve_fit_widget)
    val openFit = openAppIntent(context)
    val openCoach = openAppIntent(context, "eve://fit?view=coach")
    views.setOnClickPendingIntent(R.id.fit_root, openFit)
    views.setOnClickPendingIntent(R.id.fit_open_fit, openFit)
    views.setOnClickPendingIntent(R.id.fit_next, openCoach)
    views.setOnClickPendingIntent(R.id.fit_open_coach, openCoach)
    views.setViewVisibility(R.id.fit_empty, View.GONE)
    views.setViewVisibility(R.id.fit_coach, View.GONE)

    val data = try {
      if (json != null) JSONObject(json) else null
    } catch (_: Throwable) {
      null
    }
    val stale = data != null && data.optString("day", "").isNotEmpty() && data.optString("day", "") != todayKey()
    if (data == null || stale) {
      views.setViewVisibility(R.id.fit_empty, View.VISIBLE)
      views.setTextViewText(
        R.id.fit_empty,
        if (stale) "Otwórz EVE Fit, aby odświeżyć dzisiejszy bilans" else "Otwórz EVE Fit, aby zobaczyć dzisiejszy bilans",
      )
      views.setTextViewText(R.id.fit_subtitle, "dziennik dnia")
      views.setTextViewText(R.id.fit_kcal, "0")
      views.setTextViewText(R.id.fit_kcal_goal, "/ 0 kcal")
      views.setTextViewText(R.id.fit_remaining, "")
      views.setProgressBar(R.id.fit_progress, 1000, 0, false)
      views.setTextViewText(R.id.fit_protein, "0 g")
      views.setTextViewText(R.id.fit_carbs, "0 g")
      views.setTextViewText(R.id.fit_fat, "0 g")
      views.setTextViewText(R.id.fit_water, "0,00 l")
      views.setTextViewText(R.id.fit_water_goal, "cel 0,00 l")
      views.setTextViewText(R.id.fit_weight, "-")
      views.setTextViewText(R.id.fit_next, "Otwórz EVE Fit, aby zobaczyć dzisiejszy bilans")
      views.setViewVisibility(R.id.fit_coach, View.GONE)
      views.setOnClickPendingIntent(R.id.fit_water_add, openFit)
      return views
    }

    val kcalEaten = data.optDouble("kcalEaten", 0.0).roundToInt().coerceAtLeast(0)
    val kcalGoal = data.optDouble("kcalGoal", 0.0).roundToInt().coerceAtLeast(0)
    val kcalBurned = data.optDouble("kcalBurned", 0.0).roundToInt().coerceAtLeast(0)
    val protein = data.optDouble("protein", 0.0).roundToInt().coerceAtLeast(0)
    val carbs = data.optDouble("carbs", 0.0).roundToInt().coerceAtLeast(0)
    val fat = data.optDouble("fat", 0.0).roundToInt().coerceAtLeast(0)
    val proteinGoal = data.optDouble("proteinGoal", 0.0).roundToInt().coerceAtLeast(0)
    val carbsGoal = data.optDouble("carbsGoal", 0.0).roundToInt().coerceAtLeast(0)
    val fatGoal = data.optDouble("fatGoal", 0.0).roundToInt().coerceAtLeast(0)
    val waterMl = data.optDouble("waterMl", 0.0).roundToInt().coerceAtLeast(0)
    val waterGoalMl = data.optDouble("waterGoalMl", 0.0).roundToInt().coerceAtLeast(0)
    val subtitle = data.optString("subtitle", "")
    val remaining = kcalGoal - kcalEaten

    views.setTextViewText(R.id.fit_subtitle, if (subtitle.isNotEmpty()) subtitle else "dziennik dnia")
    views.setTextViewText(R.id.fit_kcal, formatInt(kcalEaten))
    views.setTextViewText(R.id.fit_kcal_goal, "/ ${formatInt(kcalGoal)} kcal")
    val remainingText = when {
      kcalGoal <= 0 -> ""
      remaining >= 0 -> "zostało ${formatInt(remaining)} kcal"
      else -> "przekroczono ${formatInt(-remaining)} kcal"
    }
    views.setTextViewText(R.id.fit_remaining, remainingText)
    if (kcalBurned > 0) {
      views.setTextViewText(R.id.fit_subtitle, "${if (subtitle.isNotEmpty()) "$subtitle  " else ""}spalone ${formatInt(kcalBurned)} kcal")
    }
    val ratio = if (kcalGoal > 0) (kcalEaten * 1000 / kcalGoal).coerceIn(0, 1000) else 0
    views.setProgressBar(R.id.fit_progress, 1000, ratio, false)

    views.setTextViewText(R.id.fit_protein, "$protein/$proteinGoal g")
    views.setTextViewText(R.id.fit_carbs, "$carbs/$carbsGoal g")
    views.setTextViewText(R.id.fit_fat, "$fat/$fatGoal g")

    views.setTextViewText(R.id.fit_water, formatLiters(waterMl))
    views.setTextViewText(R.id.fit_water_goal, "cel ${formatLiters(waterGoalMl)}")
    val weight = if (data.isNull("weightKg")) null else data.optDouble("weightKg", Double.NaN).takeIf { it.isFinite() }
    views.setTextViewText(
      R.id.fit_weight,
      if (weight != null) String.format(Locale.forLanguageTag("pl-PL"), "%.1f kg", weight) else "-",
    )

    val nextMeal = data.optJSONObject("nextMeal")
    val nextText = if (nextMeal != null) {
      "${nextMeal.optString("time", "")}  ${nextMeal.optString("title", "")}".trim()
    } else {
      "Brak zaplanowanego posiłku"
    }
    views.setTextViewText(R.id.fit_next, nextText)

    val focus = data.optString("focus", "")
    val nextAction = data.optJSONObject("nextAction")
    val coachParts = ArrayList<String>()
    if (focus.isNotEmpty()) coachParts.add("Trener: $focus")
    if (nextAction != null) {
      val label = "${nextAction.optString("time", "")} ${nextAction.optString("title", "")}".trim()
      if (label.isNotEmpty()) coachParts.add("Następnie: $label")
    }
    if (coachParts.isNotEmpty()) {
      views.setTextViewText(R.id.fit_coach, coachParts.joinToString("  ·  "))
      views.setViewVisibility(R.id.fit_coach, View.VISIBLE)
    } else {
      views.setViewVisibility(R.id.fit_coach, View.GONE)
    }
    views.setOnClickPendingIntent(R.id.fit_water_add, waterIntent(context, 250))
    return views
  }

  /** Appends one quick action to the queue drained by the JS host. */
  fun queueAction(
    context: Context,
    type: String,
    amount: Int? = null,
    reminderId: String? = null,
    payload: String? = null,
    at: Long = System.currentTimeMillis(),
  ) {
    if (type.isBlank()) return
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val actions = try {
      JSONArray(prefs.getString(KEY_ACTIONS, "[]"))
    } catch (_: Throwable) {
      JSONArray()
    }
    val action = JSONObject()
      .put("type", type)
      .put("at", at)
    if (amount != null) action.put("amount", amount)
    if (!reminderId.isNullOrEmpty()) action.put("reminderId", reminderId)
    if (!payload.isNullOrEmpty()) action.put("payload", payload)
    val trimmed = JSONArray()
    val start = maxOf(0, actions.length() - (MAX_ACTIONS - 1))
    for (i in start until actions.length()) {
      actions.opt(i)?.let { trimmed.put(it) }
    }
    trimmed.put(action)
    prefs.edit().putString(KEY_ACTIONS, trimmed.toString()).apply()
  }

  /** Applies the water button: updates the displayed snapshots and queues an action for JS. */
  fun applyWater(context: Context, amount: Int, reminderId: String? = null): Boolean {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_FIT, null)
    if (raw == null) {
      queueAction(context, "water", amount.coerceIn(50, 2000), reminderId)
      return false
    }
    val data = try {
      JSONObject(raw)
    } catch (_: Throwable) {
      queueAction(context, "water", amount.coerceIn(50, 2000), reminderId)
      return false
    }
    val delta = amount.coerceIn(50, 2000)
    val nextWater = (data.optDouble("waterMl", 0.0).roundToInt() + delta).coerceIn(0, 15000)
    data.put("waterMl", nextWater)
    prefs.edit().putString(KEY_FIT, data.toString()).apply()

    // Keep the EVE Coach widget in step with the same water counter.
    val coachRaw = prefs.getString(KEY_COACH, null)
    if (coachRaw != null) {
      try {
        val coach = JSONObject(coachRaw)
        coach.put("waterMl", nextWater)
        prefs.edit().putString(KEY_COACH, coach.toString()).apply()
      } catch (_: Throwable) {
        // ignore malformed coach snapshot
      }
    }

    queueAction(context, "water", delta, reminderId)
    updateAll(context)
    EveCoachWidget.updateAll(context)
    return true
  }

  /** Returns queued actions JSON and clears the queue. */
  fun takeActions(context: Context): String {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_ACTIONS, "[]") ?: "[]"
    prefs.edit().remove(KEY_ACTIONS).apply()
    return raw
  }
}

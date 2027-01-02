package dev.eve.runtime

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * EVE Coach home-screen widget (4x2, Nothing style): today's focus, the next
 * planned action (meal, training or reminder), water progress and a quick
 * +250 ml button. The host pushes the compact snapshot through `updateCoachWidget`
 * (derived from the plugin dashboard); this object persists it in the shared
 * widget preferences so the provider can rebuild it without JS.
 */
object EveCoachWidget {
  private const val PREFS = EveFitWidget.PREFS
  private const val KEY_COACH = EveFitWidget.KEY_COACH

  fun save(context: Context, json: String): Boolean {
    val payload = try {
      if (json == "null") null else JSONObject(json)
    } catch (_: Throwable) {
      return false
    }
    val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
    if (payload == null) editor.remove(KEY_COACH) else editor.putString(KEY_COACH, payload.toString())
    editor.apply()
    updateAll(context)
    return true
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val ids = manager.getAppWidgetIds(ComponentName(context, EveCoachWidgetProvider::class.java))
    if (ids.isEmpty()) return
    val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_COACH, null)
    for (id in ids) manager.updateAppWidget(id, build(context, json))
  }

  private fun openCoachIntent(context: Context): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("eve://fit?view=coach")).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context,
      210,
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
      211,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun todayKey(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  private fun formatLiters(ml: Int): String =
    String.format(Locale.forLanguageTag("pl-PL"), "%.2f l", ml / 1000.0)

  private fun build(context: Context, json: String?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.eve_coach_widget)
    val openCoach = openCoachIntent(context)
    views.setOnClickPendingIntent(R.id.coach_root, openCoach)
    views.setOnClickPendingIntent(R.id.coach_next, openCoach)
    views.setOnClickPendingIntent(R.id.coach_water_add, waterIntent(context, 250))
    views.setViewVisibility(R.id.coach_meal_done, View.GONE)

    val data = try {
      if (json != null) JSONObject(json) else null
    } catch (_: Throwable) {
      null
    }
    val stale = data != null && data.optString("day", "").isNotEmpty() && data.optString("day", "") != todayKey()
    if (data == null || stale) {
      views.setViewVisibility(R.id.coach_empty, View.VISIBLE)
      views.setViewVisibility(R.id.coach_body, View.GONE)
      views.setTextViewText(R.id.coach_subtitle, "plan dnia")
      return views
    }

    views.setViewVisibility(R.id.coach_empty, View.GONE)
    views.setViewVisibility(R.id.coach_body, View.VISIBLE)
    val subtitle = data.optString("subtitle", "")
    views.setTextViewText(R.id.coach_subtitle, if (subtitle.isNotEmpty()) subtitle else "trener EVE")
    val focus = data.optString("focus", "")
    views.setTextViewText(R.id.coach_focus, if (focus.isNotEmpty()) focus else "Plan dnia")

    val next = data.optJSONObject("nextAction")
    val nextText = if (next != null) {
      "${next.optString("time", "")}  ${next.optString("title", "")}".trim()
    } else {
      "Brak zaplanowanych działań na dziś"
    }
    views.setTextViewText(R.id.coach_next, nextText)

    val waterMl = data.optDouble("waterMl", 0.0).roundToInt().coerceAtLeast(0)
    val waterGoalMl = data.optDouble("waterGoalMl", 0.0).roundToInt().coerceAtLeast(0)
    val waterText = if (waterGoalMl > 0) {
      "${formatLiters(waterMl)} / ${formatLiters(waterGoalMl)}"
    } else {
      formatLiters(waterMl)
    }
    views.setTextViewText(R.id.coach_water, waterText)

    val nextMealId = data.optString("nextMealId", "")
    if (nextMealId.isNotEmpty()) {
      views.setViewVisibility(R.id.coach_meal_done, View.VISIBLE)
      val mealIntent = Intent(context, EveWidgetActionReceiver::class.java)
        .setAction(EveWidgetActionReceiver.ACTION_COACH_MEAL_DONE)
        .putExtra(EveWidgetActionReceiver.EXTRA_PAYLOAD, nextMealId)
      val mealPending = PendingIntent.getBroadcast(
        context,
        212,
        mealIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      views.setOnClickPendingIntent(R.id.coach_meal_done, mealPending)
    }
    return views
  }
}

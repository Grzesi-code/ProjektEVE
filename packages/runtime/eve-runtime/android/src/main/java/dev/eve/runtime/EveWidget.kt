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

/**
 * Home-screen widget (2x2, Nothing style): upcoming reminders + "Otwórz EVE".
 * The JS layer pushes pre-formatted rows (`{ empty, rows: [{line1, line2, deepLink?}] }`)
 * through the `updateWidget` module function; the last payload is kept in SharedPreferences
 * so the provider can rebuild RemoteViews on system-driven updates (widget re-added after
 * reboot, resize, etc.) without JS involvement.
 */
object EveWidget {
  private const val PREFS = "eve.widget"
  private const val KEY_DATA = "data"
  private const val MAX_ROWS = 3

  fun save(context: Context, json: String): Boolean {
    // Validate before persisting so a malformed payload can never brick the widget.
    try {
      JSONObject(json)
    } catch (_: Throwable) {
      return false
    }
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_DATA, json).apply()
    updateAll(context)
    return true
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context) ?: return
    val ids = manager.getAppWidgetIds(ComponentName(context, EveWidgetProvider::class.java))
    if (ids.isEmpty()) return
    val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_DATA, null)
    for (id in ids) {
      manager.updateAppWidget(id, build(context, json))
    }
  }

  private fun launchIntent(context: Context): PendingIntent {
    val fallback = Intent(Intent.ACTION_VIEW, Uri.parse("eve://")).setPackage(context.packageName)
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: fallback
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun deepLinkIntent(context: Context, deepLink: String, slot: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLink)).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context,
      100 + slot,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun rowViewId(slot: Int, part: String): Int =
    when (slot to part) {
      0 to "row" -> R.id.widget_row0
      1 to "row" -> R.id.widget_row1
      2 to "row" -> R.id.widget_row2
      0 to "l1" -> R.id.widget_row0_l1
      1 to "l1" -> R.id.widget_row1_l1
      2 to "l1" -> R.id.widget_row2_l1
      0 to "l2" -> R.id.widget_row0_l2
      1 to "l2" -> R.id.widget_row1_l2
      else -> R.id.widget_row2_l2
    }

  private fun build(context: Context, json: String?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.eve_widget)
    val openApp = launchIntent(context)
    views.setOnClickPendingIntent(R.id.widget_header, openApp)
    views.setOnClickPendingIntent(R.id.widget_button, openApp)
    try {
      val subtitle = if (json != null) JSONObject(json).optString("subtitle", "") else ""
      if (subtitle.isNotEmpty()) views.setTextViewText(R.id.widget_subtitle, subtitle)
    } catch (_: Throwable) {
      // keep the default header when the payload is incomplete
    }
    var used = 0
    try {
      val array: JSONArray? = if (json != null) JSONObject(json).optJSONArray("rows") else null
      if (array != null) {
        for (i in 0 until minOf(array.length(), MAX_ROWS)) {
          val row = array.optJSONObject(i) ?: continue
          val line1 = row.optString("line1", "")
          val line2 = row.optString("line2", "")
          val deepLink = row.optString("deepLink", "")
          views.setTextViewText(rowViewId(i, "l1"), line1)
          views.setTextViewText(rowViewId(i, "l2"), line2)
          views.setOnClickPendingIntent(
            rowViewId(i, "row"),
            if (deepLink.isNotEmpty()) deepLinkIntent(context, deepLink, i) else openApp,
          )
          views.setViewVisibility(rowViewId(i, "row"), View.VISIBLE)
          used += 1
        }
      }
    } catch (_: Throwable) {
      // corrupted payload — render the empty state instead of crashing the launcher
    }
    for (i in used until MAX_ROWS) {
      views.setViewVisibility(rowViewId(i, "row"), View.GONE)
    }
    views.setViewVisibility(R.id.widget_empty, if (used == 0) View.VISIBLE else View.GONE)
    return views
  }
}
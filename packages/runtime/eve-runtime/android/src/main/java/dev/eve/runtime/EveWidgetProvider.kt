package dev.eve.runtime

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** System entry point of the EVE home-screen widget; rebuilds from the last JS payload. */
class EveWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    EveWidget.updateAll(context)
  }
}
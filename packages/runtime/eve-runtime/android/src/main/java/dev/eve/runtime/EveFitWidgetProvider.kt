package dev.eve.runtime

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** System entry point of the EVE Fit dashboard widget; rebuilds from the last JS payload. */
class EveFitWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    EveFitWidget.updateAll(context)
  }
}

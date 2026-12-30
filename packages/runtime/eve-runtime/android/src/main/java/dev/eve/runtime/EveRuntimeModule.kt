package dev.eve.runtime

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge for the EVE engine foreground service (see `@eve/runtime`). */
class EveRuntimeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EveRuntime")

    Function("getEngineInfo") {
      EveEngineService.resetIfDead()
      EveEngineService.info()
    }

    Function("startEngine") { port: Int ->
      val context = appContext.reactContext?.applicationContext
        ?: throw IllegalStateException("Brak kontekstu Androida")
      val intent = Intent(context, EveEngineService::class.java)
        .setAction(EveEngineService.ACTION_START)
        .putExtra(EveEngineService.EXTRA_PORT, port)
      context.startForegroundService(intent)
      true
    }

    Function("stopEngine") {
      val context = appContext.reactContext?.applicationContext ?: return@Function false
      try {
        context.startService(
          Intent(context, EveEngineService::class.java).setAction(EveEngineService.ACTION_STOP),
        )
      } catch (_: Throwable) {
        context.stopService(Intent(context, EveEngineService::class.java))
      }
      true
    }
  }
}

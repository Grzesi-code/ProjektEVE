package dev.eve.runtime

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** JS bridge for the EVE engine foreground service (see `@eve/runtime`). */
class EveRuntimeModule : Module() {
  /** Memory files live next to the engine's global config: `<filesDir>/engine/home/.config/opencode`. */
  private fun memoryFile(name: String): File {
    if (name != "AGENTS.md" && name != "MEMORY.md") {
      throw IllegalArgumentException("Niedozwolona nazwa pliku pamięci: $name")
    }
    val context = appContext.reactContext?.applicationContext
      ?: throw IllegalStateException("Brak kontekstu Androida")
    val configDir = File(File(File(File(context.filesDir, "engine"), "home"), ".config"), "opencode")
    return File(configDir, name)
  }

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

    /** Writes one of the two generated memory files (AGENTS.md / MEMORY.md) atomically. */
    Function("writeMemoryFile") { name: String, content: String ->
      val target = memoryFile(name)
      target.parentFile?.mkdirs()
      val tmp = File(target.parentFile, "$name.tmp")
      tmp.writeText(content, Charsets.UTF_8)
      if (target.exists()) target.delete()
      if (!tmp.renameTo(target)) {
        target.writeText(content, Charsets.UTF_8)
        tmp.delete()
      }
      true
    }

    Function("deleteMemoryFile") { name: String ->
      val target = memoryFile(name)
      !target.exists() || target.delete()
    }

    Function("readMemoryFile") { name: String ->
      val target = memoryFile(name)
      if (target.exists()) target.readText(Charsets.UTF_8) else null
    }
  }
}

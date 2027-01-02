package dev.eve.runtime

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File

/** JS bridge for the EVE engine foreground service (see `@eve/runtime`). */
class EveRuntimeModule : Module() {
  private companion object {
    const val MAX_STORAGE_FILES = 20_000
    val MODEL_SEGMENT = Regex("^models(\\.|$)", RegexOption.IGNORE_CASE)
    val HISTORY_DB = Regex("^opencode.*\\.(db|sqlite)(-wal|-shm|-journal)?$", RegexOption.IGNORE_CASE)
  }

  private data class StorageScan(
    val files: MutableList<Map<String, Any>> = ArrayList(),
    var count: Int = 0,
    var truncated: Boolean = false,
  )

  private fun context(): Context =
    appContext.reactContext?.applicationContext ?: throw IllegalStateException("Brak kontekstu Androida")

  /** Memory files live next to the engine's global config: `<filesDir>/engine/home/.config/opencode`. */
  private fun memoryFile(name: String): File {
    if (name != "AGENTS.md" && name != "MEMORY.md") {
      throw IllegalArgumentException("Niedozwolona nazwa pliku pamięci: $name")
    }
    val configDir = File(File(File(File(context().filesDir, "engine"), "home"), ".config"), "opencode")
    return File(configDir, name)
  }

  /** Mirrors `isModelStoragePath` in `@eve/core`: a segment starting with "models" (models.json, models/…). */
  private fun isModelPath(relativePath: String): Boolean =
    relativePath.split('/').any { MODEL_SEGMENT.containsMatchIn(it) }

  private fun scanDir(dir: File, prefix: String, scan: StorageScan, depth: Int = 0) {
    if (depth > 24 || scan.truncated) return
    val children = try {
      dir.listFiles()
    } catch (_: Throwable) {
      null
    } ?: return
    for (child in children) {
      if (scan.truncated) return
      try {
        val path = "$prefix/${child.name}"
        if (child.isDirectory) {
          scanDir(child, path, scan, depth + 1)
        } else if (child.isFile) {
          if (scan.count >= MAX_STORAGE_FILES) {
            scan.truncated = true
            return
          }
          scan.files.add(mapOf("path" to path, "bytes" to child.length()))
          scan.count += 1
        }
      } catch (_: Throwable) {
      }
    }
  }

  /** Walks private app storage and returns every file with its size, plus read-only APK/lib sizes. */
  private fun scanStorage(): Map<String, Any?> {
    val ctx = context()
    val scan = StorageScan()
    scanDir(ctx.filesDir, "files", scan)
    scanDir(ctx.cacheDir, "cache", scan)
    ctx.codeCacheDir?.let { scanDir(it, "code_cache", scan) }
    val dataDir = File(ctx.applicationInfo.dataDir)
    scanDir(File(dataDir, "databases"), "databases", scan)
    scanDir(File(dataDir, "shared_prefs"), "shared_prefs", scan)
    try {
      scanDir(ctx.noBackupFilesDir, "no_backup", scan)
    } catch (_: Throwable) {
    }

    val appInfo = ctx.applicationInfo
    val apkFiles = ArrayList<File>()
    appInfo.sourceDir?.let { apkFiles.add(File(it)) }
    appInfo.splitSourceDirs?.forEach { apkFiles.add(File(it)) }
    val apkBytes = apkFiles.sumOf { file -> try { if (file.isFile) file.length() else 0L } catch (_: Throwable) { 0L } }
    val nativeLibBytes = try {
      File(appInfo.nativeLibraryDir).listFiles()?.filter { it.isFile }?.sumOf { it.length() } ?: 0L
    } catch (_: Throwable) {
      0L
    }
    return mapOf(
      "files" to scan.files,
      "truncated" to scan.truncated,
      "apkBytes" to apkBytes,
      "nativeLibBytes" to nativeLibBytes,
    )
  }

  /** Deletes directory contents (optionally skipping model files); returns freed bytes. The directory itself stays. */
  private fun clearDirContents(dir: File, relPrefix: String, skipModels: Boolean): Long {
    var freed = 0L
    val children = try {
      dir.listFiles()
    } catch (_: Throwable) {
      null
    } ?: return 0L
    for (child in children) {
      val rel = if (relPrefix.isEmpty()) child.name else "$relPrefix/${child.name}"
      try {
        if (child.isDirectory) {
          freed += clearDirContents(child, rel, skipModels)
          try {
            if (child.listFiles()?.isEmpty() == true) child.delete()
          } catch (_: Throwable) {
          }
        } else if (child.isFile) {
          if (skipModels && isModelPath(rel)) continue
          val size = child.length()
          if (child.delete()) freed += size
        }
      } catch (_: Throwable) {
      }
    }
    return freed
  }

  /** Deletes only model files under [dir]; returns freed bytes. Empty directories are removed. */
  private fun deleteModelFiles(dir: File, relPrefix: String): Long {
    var freed = 0L
    val children = try {
      dir.listFiles()
    } catch (_: Throwable) {
      null
    } ?: return 0L
    for (child in children) {
      val rel = if (relPrefix.isEmpty()) child.name else "$relPrefix/${child.name}"
      try {
        if (child.isDirectory) {
          freed += deleteModelFiles(child, rel)
          try {
            if (child.listFiles()?.isEmpty() == true) child.delete()
          } catch (_: Throwable) {
          }
        } else if (child.isFile && isModelPath(rel)) {
          val size = child.length()
          if (child.delete()) freed += size
        }
      } catch (_: Throwable) {
      }
    }
    return freed
  }

  private fun clearStorageCacheNative(): Long {
    val ctx = context()
    val engine = File(ctx.filesDir, "engine")
    var freed = 0L
    freed += clearDirContents(ctx.cacheDir, "", true)
    ctx.codeCacheDir?.let { freed += clearDirContents(it, "", true) }
    freed += clearDirContents(File(engine, "tmp"), "", true)
    return freed
  }

  private fun clearStorageModelsNative(): Long {
    val ctx = context()
    val engine = File(ctx.filesDir, "engine")
    var freed = 0L
    freed += deleteModelFiles(ctx.cacheDir, "")
    ctx.codeCacheDir?.let { freed += deleteModelFiles(it, "") }
    freed += deleteModelFiles(File(engine, "tmp"), "")
    freed += deleteModelFiles(File(File(engine, "home"), ".cache"), "")
    return freed
  }

  /**
   * Deletes the OpenCode chat history database files (opencode*.db, -wal, -shm) under the engine's
   * share dir. Must only be called while the engine is stopped so SQLite is not writing to them;
   * the engine recreates the database on next start. Returns freed bytes.
   */
  private fun clearStorageHistoryNative(): Long {
    val ctx = context()
    val opencodeDir = File(File(ctx.filesDir, "engine"), "home/.local/share/opencode")
    var freed = 0L
    try {
      opencodeDir.listFiles()?.forEach { child ->
        if (child.isFile && HISTORY_DB.matches(child.name)) {
          val size = child.length()
          if (child.delete()) freed += size
        }
      }
    } catch (_: Throwable) {
    }
    return freed
  }

  private fun clearStorageLogsNative(): Long {
    val ctx = context()
    val engine = File(ctx.filesDir, "engine")
    val home = File(engine, "home")
    var freed = 0L
    try {
      engine.listFiles()?.forEach { child ->
        if (child.isFile && child.name.startsWith("engine.log")) {
          val size = child.length()
          if (child.delete()) freed += size
        }
      }
    } catch (_: Throwable) {
    }
    freed += clearDirContents(File(home, ".local/share/opencode/log"), "", false)
    freed += clearDirContents(File(home, ".local/state/opencode/log"), "", false)
    return freed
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

    /**
     * Writes EVE's generated `opencode.json` (web search provider selection) into the engine's
     * global OpenCode config directory. The content must be a JSON object.
     */
    Function("writeOpenCodeConfig") { json: String ->
      val parsed = JSONObject(json) // throws on malformed input; caught by the JS caller
      val configDir = File(File(File(File(context().filesDir, "engine"), "home"), ".config"), "opencode")
      configDir.mkdirs()
      val target = File(configDir, "opencode.json")
      val tmp = File(configDir, "opencode.json.tmp")
      tmp.writeText(parsed.toString(2), Charsets.UTF_8)
      if (target.exists()) target.delete()
      if (!tmp.renameTo(target)) {
        target.writeText(parsed.toString(2), Charsets.UTF_8)
        tmp.delete()
      }
      true
    }

    /**
     * Stores optional provider API keys (env name → secret) in `<filesDir>/engine/search-keys.json`.
     * EveEngineService reads this file before launching the engine and passes the keys as env vars.
     * Only the known provider env var names are accepted so the file can never inject arbitrary env.
     */
    Function("writeSearchKeys") { json: String ->
      val parsed = JSONObject(json)
      val allowed = setOf(
        "EXA_API_KEY",
        "FIRECRAWL_API_KEY",
        "TAVILY_API_KEY",
        "PERPLEXITY_API_KEY",
        "PARALLEL_API_KEY",
        "TINYFISH_API_KEY",
        "NVIDIA_API_KEY",
      )
      val clean = JSONObject()
      for (name in allowed) {
        val value = parsed.optString(name, "").trim()
        if (value.isNotEmpty()) clean.put(name, value)
      }
      val engineRoot = File(context().filesDir, "engine")
      engineRoot.mkdirs()
      val target = File(engineRoot, "search-keys.json")
      if (clean.length() == 0) {
        if (target.exists()) target.delete()
      } else {
        val tmp = File(engineRoot, "search-keys.json.tmp")
        tmp.writeText(clean.toString(), Charsets.UTF_8)
        if (target.exists()) target.delete()
        if (!tmp.renameTo(target)) {
          target.writeText(clean.toString(), Charsets.UTF_8)
          tmp.delete()
        }
      }
      true
    }

    /**
     * Opens the Android system installer for a downloaded update APK (`EVE-x.y.z-arm64.apk` in the
     * app cache). The final "Install" tap happens in the system dialog — Android does not allow
     * silent sideloading without root/device owner. The cache file is served through
     * expo-file-system's FileProvider (authority `<pkg>.FileSystemFileProvider`, segment
     * `cached_expo_files` covers the whole cache dir), so no provider of our own is needed.
     */
    Function("installApk") { path: String ->
      try {
        val file = File(path.removePrefix("file://"))
        if (!file.exists() || !file.name.endsWith(".apk")) return@Function false
        val ctx = context()
        val relative = file.relativeTo(ctx.cacheDir).path.replace('\\', '/')
        val uri = Uri.parse("content://${ctx.packageName}.FileSystemFileProvider/cached_expo_files/$relative")
        val intent = Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(uri, "application/vnd.android.package-archive")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        ctx.startActivity(intent)
        true
      } catch (_: Throwable) {
        false
      }
    }

    /* ------------------------------ notifications ------------------------------ */

    /** True when the system allows EVE to post notifications. */
    Function("areNotificationsEnabled") { EveNotifier.areEnabled(context()) }

    /**
     * Asks for POST_NOTIFICATIONS (Android 13+): the system dialog when an activity is in the
     * foreground, otherwise the app's notification settings. No-op when already granted.
     */
    Function("requestNotificationPermission") {
      val ctx = context()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !EveNotifier.areEnabled(ctx)) {
        val activity = appContext.currentActivity
        if (activity != null) {
          ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4711)
        } else {
          runCatching {
            ctx.startActivity(
              Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
          }
        }
      }
      true
    }

    /** Posts an immediate notification (`reminder` | `update` | `chat` | `engine`). */
    Function("notifyNow") { category: String, title: String, body: String, deepLink: String ->
      EveNotifier.postNow(context(), category, title, body, deepLink.ifEmpty { null })
    }

    /** Adds or replaces one pending reminder from its JSON record (category, actions, payload). */
    Function("scheduleReminder") { json: String ->
      try {
        val o = JSONObject(json)
        val id = o.optString("id", "")
        val title = o.optString("title", "")
        val atMillis = o.optDouble("at", Double.NaN)
        if (id.isBlank() || !atMillis.isFinite() || title.isBlank()) return@Function false
        val actions = ArrayList<EveNotifier.ReminderAction>()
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
            actions.add(EveNotifier.ReminderAction(action, label, kind))
          }
        }
        val category = o.optString("category", "reminder").let {
          if (it == "coach" || it == "reminder") it else "reminder"
        }
        EveNotifier.upsertReminder(
          context(),
          EveNotifier.ReminderRecord(
            id = id,
            title = title,
            body = o.optString("body", ""),
            at = Math.round(atMillis),
            deepLink = o.optString("deepLink", "").ifEmpty { null },
            category = category,
            payload = o.optString("payload", "").ifEmpty { null },
            actions = actions,
            snoozeMinutes = o.optInt("snoozeMinutes", 15).coerceIn(1, 180),
          ),
        )
      } catch (_: Throwable) {
        false
      }
    }

    /** Cancels one pending reminder by id. */
    Function("cancelReminder") { id: String -> EveNotifier.cancelReminder(context(), id) }

    /** Pending reminders as a JSON array string. */
    Function("listReminders") { EveNotifier.listReminders(context()) }

    /** Replaces the whole pending mirror from JS (boot sync; JS storage is the source of truth). */
    Function("syncReminders") { json: String ->
      try {
        EveNotifier.syncReminders(context(), json)
      } catch (_: Throwable) {
        false
      }
    }

    /* --------------------------------- network --------------------------------- */

    /**
     * Internet connectivity status from ConnectivityManager — no test traffic is sent.
     * `validated` distinguishes "connected to a network" from "the network actually reaches
     * the internet" (captive portals, broken Wi-Fi). Returns JSON:
     * `{ available, validated, type: none|wifi|cellular|ethernet|vpn|other }`.
     */
    Function("getNetworkStatus") {
      val cm = context().getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        ?: return@Function JSONObject().put("available", false).put("validated", false).put("type", "none").toString()
      val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
      val type =
        when {
          caps == null -> "none"
          caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
          caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
          caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
          caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "vpn"
          else -> "other"
        }
      JSONObject()
        .put("available", caps != null)
        .put("validated", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
        .put("type", type)
        .toString()
    }

    /* --------------------------------- widgets --------------------------------- */

    /** Stores the widget payload (JSON from JS) and rebuilds every EVE widget instance. */
    Function("updateWidget") { json: String -> EveWidget.save(context(), json) }

    /** Shows or clears the ongoing daily progress notification (`null` clears it). */
    Function("updateProgressNotification") { json: String ->
      try {
        EveNotifier.updateProgress(context(), json)
      } catch (_: Throwable) {
        false
      }
    }

    /** Stores the EVE Fit dashboard snapshot (`null` clears it) and rebuilds its instances. */
    Function("updateFitWidget") { json: String -> EveFitWidget.save(context(), json) }

    /** Stores the EVE Coach widget snapshot (`null` clears it) and rebuilds its instances. */
    Function("updateCoachWidget") { json: String -> EveCoachWidget.save(context(), json) }

    /** Returns queued widget button actions (JSON array) and clears the queue. */
    Function("takeWidgetActions") { EveFitWidget.takeActions(context()) }

    /* -------------------------------- clipboard -------------------------------- */

    /**
     * Cheap check for an image in the system clipboard (no bytes are read). Android 10+ only
     * allows clipboard access while the app has window focus — the chat composer satisfies that.
     */
    Function("hasClipboardImage") {
      try {
        val cm = context().getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@Function false
        val clip = cm.primaryClip ?: return@Function false
        if (clip.itemCount == 0) return@Function false
        for (i in 0 until clip.itemCount) {
          if (clip.getItemAt(i).uri != null) return@Function true
        }
        false
      } catch (_: Throwable) {
        false
      }
    }

    /**
     * First clipboard image as base64 (original bytes: JPEG/PNG/…; the JS layer sniffs the
     * format from the magic bytes). Null when there is no image or it exceeds 25 MB.
     */
    Function("getClipboardImage") {
      try {
        val cm = context().getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@Function null
        val clip = cm.primaryClip ?: return@Function null
        val maxBytes = 25L * 1024 * 1024
        for (i in 0 until clip.itemCount) {
          val uri = clip.getItemAt(i).uri ?: continue
          val bytes = context().contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: continue
          if (bytes.isEmpty() || bytes.size > maxBytes) continue
          return@Function android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
        }
        null
      } catch (_: Throwable) {
        null
      }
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

    /** Data panel: file list + sizes of private app storage, APK and extracted native libs. */
    Function("getStorageSnapshot") { scanStorage() }

    /** Clears cache/code_cache/engine tmp (keeps model files); returns freed bytes. */
    Function("clearStorageCache") { clearStorageCacheNative() }

    /** Deletes cached model files only; returns freed bytes. */
    Function("clearStorageModels") { clearStorageModelsNative() }

    /** Deletes engine logs (engine.log*, OpenCode log dirs); returns freed bytes. */
    Function("clearStorageLogs") { clearStorageLogsNative() }

    /** Deletes chat history DB files; call only while the engine is stopped. Returns freed bytes. */
    Function("clearStorageHistory") { clearStorageHistoryNative() }
  }
}

package dev.eve.runtime

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.Build
import android.os.IBinder
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Runs the embedded OpenCode binary (`libopencode.so serve --hostname 127.0.0.1 --port N`)
 * as a foreground service, so the assistant engine survives while the user is in other apps.
 *
 * Security notes:
 *  - binds to loopback only; the random password printed by `opencode serve` is captured from
 *    stdout and handed to the JS layer through [info] — never written to logs or disk.
 *  - all engine data (sessions, provider keys, config) lives in the app's private files dir.
 */
class EveEngineService : Service() {

  companion object {
    const val ACTION_START = "dev.eve.runtime.action.START"
    const val ACTION_STOP = "dev.eve.runtime.action.STOP"
    const val EXTRA_PORT = "port"

    private const val CHANNEL_ID = "eve_engine"
    private const val NOTIFICATION_ID = 4101
    private const val MAX_LOG_BYTES = 1_000_000L

    const val STATUS_STOPPED = "stopped"
    const val STATUS_STARTING = "starting"
    const val STATUS_RUNNING = "running"
    const val STATUS_ERROR = "error"

    @Volatile var status: String = STATUS_STOPPED
    @Volatile var pid: Int = -1
    @Volatile var port: Int = 4097
    @Volatile var password: String = ""
    @Volatile var startedAt: Long = 0L
    @Volatile var error: String? = null
    @Volatile var logPath: String = ""

    private val PASSWORD_LINE = Regex("^server password\\s+(\\S+)\\s*$")
    private val LISTENING_LINE = Regex("^server listening on\\s+(\\S+)")

    fun info(): Map<String, Any?> = mapOf(
      "status" to status,
      "pid" to pid,
      "port" to port,
      "password" to password,
      "startedAt" to startedAt,
      "error" to error,
      "logPath" to logPath,
    )

    /** Reset state when the app process starts fresh (no service running yet). */
    fun resetIfDead() {
      if (status != STATUS_STARTING && status != STATUS_RUNNING) {
        status = STATUS_STOPPED
        pid = -1
        password = ""
        error = null
      }
    }
  }

  @Volatile private var process: Process? = null
  @Volatile private var stopRequested = false
  private val logLock = Any()
  private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale.US)

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopRequested = true
      stopEngineProcess()
      status = STATUS_STOPPED
      pid = -1
      password = ""
      removeNotification()
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }

    val requestedPort = intent?.getIntExtra(EXTRA_PORT, 4097) ?: 4097
    startForegroundCompat(buildNotification("Uruchamiam lokalny silnik…", false))

    val current = process
    if (current != null && current.isAlive) {
      return START_STICKY
    }
    if (status == STATUS_STARTING) {
      // already launching
      return START_STICKY
    }

    stopRequested = false
    error = null
    password = ""
    pid = -1
    port = requestedPort
    startedAt = System.currentTimeMillis()
    status = STATUS_STARTING
    Thread({ runEngine(requestedPort) }, "eve-engine-launcher").start()
    return START_STICKY
  }

  override fun onDestroy() {
    stopRequested = true
    stopEngineProcess()
    if (status != STATUS_ERROR) {
      status = STATUS_STOPPED
      password = ""
    }
    pid = -1
    super.onDestroy()
  }

  private fun startForegroundCompat(notification: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  /* ------------------------------ engine process ------------------------------ */

  private fun runEngine(enginePort: Int) {
    try {
      val binary = File(applicationInfo.nativeLibraryDir, "libopencode.so")
      if (!binary.exists()) {
        fail("Brak binarki silnika w APK (libopencode.so).")
        return
      }
      if (!binary.canExecute()) binary.setExecutable(true)

      val engineRoot = File(filesDir, "engine")
      val home = File(engineRoot, "home")
      val tmp = File(engineRoot, "tmp")
      val work = File(engineRoot, "work")
      listOf(
        engineRoot,
        home,
        tmp,
        work,
        File(home, ".config"),
        File(home, ".config/opencode"),
        File(home, ".local/share"),
        File(home, ".local/state"),
        File(home, ".cache"),
      ).forEach { it.mkdirs() }

      val logFile = File(engineRoot, "engine.log")
      rotateLog(logFile)
      logPath = logFile.absolutePath

      val builder = ProcessBuilder(
        binary.absolutePath,
        "serve",
        "--hostname",
        "127.0.0.1",
        "--port",
        enginePort.toString(),
      )
      builder.directory(work)
      builder.redirectErrorStream(true)
      val env = builder.environment()
      env["HOME"] = home.absolutePath
      env["TMPDIR"] = tmp.absolutePath
      env["TMP"] = tmp.absolutePath
      env["TEMP"] = tmp.absolutePath
      env["XDG_CONFIG_HOME"] = File(home, ".config").absolutePath
      env["XDG_DATA_HOME"] = File(home, ".local/share").absolutePath
      env["XDG_STATE_HOME"] = File(home, ".local/state").absolutePath
      env["XDG_CACHE_HOME"] = File(home, ".cache").absolutePath
      env["PATH"] = System.getenv("PATH") ?: "/system/bin:/system/xbin"
      env["TERM"] = "dumb"
      env["NO_COLOR"] = "1"

      // Android refuses to exec binaries downloaded into the app's data dir (W^X), so
      // ripgrep ships as libripgrep.so in nativeLibraryDir and OpenCode is pointed at it.
      val ripgrep = File(applicationInfo.nativeLibraryDir, "libripgrep.so")
      if (ripgrep.exists()) {
        if (!ripgrep.canExecute()) ripgrep.setExecutable(true)
        env["OPENCODE_RIPGREP_PATH"] = ripgrep.absolutePath
      }

      // Optional provider keys (web search: Exa, Firecrawl, Tavily, Perplexity, Parallel, TinyFish;
      // plus NVIDIA_API_KEY for the NIM provider). Stored by the JS layer in the app's private
      // engine dir; never logged.
      val searchKeysFile = File(engineRoot, "search-keys.json")
      if (searchKeysFile.exists()) {
        try {
          val keys = org.json.JSONObject(searchKeysFile.readText(Charsets.UTF_8))
          val allowed = listOf(
            "EXA_API_KEY",
            "FIRECRAWL_API_KEY",
            "TAVILY_API_KEY",
            "PERPLEXITY_API_KEY",
            "PARALLEL_API_KEY",
            "TINYFISH_API_KEY",
            "NVIDIA_API_KEY",
          )
          for (name in allowed) {
            val value = keys.optString(name, "").trim()
            if (value.isNotEmpty()) env[name] = value
          }
        } catch (_: Throwable) {
          // ignore malformed key file — web search still works with keyless providers
        }
      }

      val proc = builder.start()
      process = proc
      pid = pidOf(proc)
      // The process is alive; the JS layer still waits for /api/info + the captured password.
      status = STATUS_RUNNING

      val reader = Thread({ pumpOutput(proc, logFile) }, "eve-engine-log")
      reader.isDaemon = true
      reader.start()

      val exitCode = proc.waitFor()
      try {
        reader.join(1500)
      } catch (_: InterruptedException) {
      }

      if (stopRequested) {
        if (status != STATUS_ERROR) status = STATUS_STOPPED
        pid = -1
        removeNotification()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      } else {
        fail("Silnik zakończył się nieoczekiwanie (kod $exitCode).")
      }
    } catch (t: Throwable) {
      fail(t.message ?: t.javaClass.simpleName)
    }
  }

  /**
   * Android's java.lang.Process does not expose the child pid through the public SDK,
   * so read it reflectively (hidden `pid` field on Android 10+, `pid()` method on newer runtimes).
   */
  private fun pidOf(proc: Process): Int {
    try {
      val method = proc.javaClass.getMethod("pid")
      val value = method.invoke(proc)
      if (value is Number) return value.toInt()
    } catch (_: Throwable) {
    }
    try {
      val field = proc.javaClass.getDeclaredField("pid")
      field.isAccessible = true
      val value = field.get(proc)
      if (value is Number) return value.toInt()
    } catch (_: Throwable) {
    }
    return -1
  }

  /** Reads engine stdout+stderr, appends to the private log file and captures the password. */
  private fun pumpOutput(proc: Process, logFile: File) {
    try {
      BufferedReader(InputStreamReader(proc.inputStream)).use { reader ->
        while (true) {
          val line = reader.readLine() ?: break
          val safe = if (line.length > 4000) line.substring(0, 4000) + "…" else line
          appendLog(logFile, safe)
          if (safe.contains("server password")) {
            // never persist the password line itself
            val match = PASSWORD_LINE.matchEntire(safe)
            if (match != null) {
              password = match.groupValues[1]
              updateNotification("EVE działa · 127.0.0.1:$port", true)
            }
          } else if (LISTENING_LINE.containsMatchIn(safe) && password.isNotEmpty()) {
            updateNotification("EVE działa · 127.0.0.1:$port", true)
          }
        }
      }
    } catch (_: Throwable) {
      // stream closed when the process exits
    }
  }

  private fun appendLog(logFile: File, line: String) {
    // The password line is printed as "server password <secret>" — mask it in the log.
    val masked = if (line.contains("server password")) "server password ********" else line
    synchronized(logLock) {
      try {
        FileOutputStream(logFile, true).use { out ->
          out.write("[${timeFormat.format(Date())}] $masked\n".toByteArray())
        }
      } catch (_: Throwable) {
      }
    }
  }

  private fun rotateLog(logFile: File) {
    try {
      if (logFile.exists() && logFile.length() > MAX_LOG_BYTES) {
        val old = File(logFile.parentFile, "engine.log.1")
        if (old.exists()) old.delete()
        logFile.renameTo(old)
      }
    } catch (_: Throwable) {
    }
  }

  private fun fail(message: String) {
    status = STATUS_ERROR
    error = message
    pid = -1
    password = ""
    process = null
    updateNotification("Silnik zatrzymany — otwórz EVE, aby spróbować ponownie", false)
    stopForeground(STOP_FOREGROUND_DETACH)
    stopSelf()
  }

  private fun stopEngineProcess() {
    val proc = process ?: return
    process = null
    try {
      proc.destroy()
    } catch (_: Throwable) {
    }
    Thread {
      try {
        if (!proc.waitFor(2500, TimeUnit.MILLISECONDS)) proc.destroyForcibly()
      } catch (_: Throwable) {
        try {
          proc.destroyForcibly()
        } catch (_: Throwable) {
        }
      }
    }.start()
  }

  /* ------------------------------- notification ------------------------------- */

  private fun createChannel() {
    val nm = getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel(CHANNEL_ID) == null) {
      val channel = NotificationChannel(CHANNEL_ID, "Silnik EVE", NotificationManager.IMPORTANCE_LOW)
      channel.description = "Działanie lokalnego silnika EVE (OpenCode) na telefonie"
      channel.setShowBadge(false)
      channel.enableVibration(false)
      channel.setSound(null, null)
      nm.createNotificationChannel(channel)
    }
  }

  private fun buildNotification(text: String, running: Boolean): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val builder = Notification.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.eve_notif)
      .setContentTitle("EVE")
      .setContentText(text)
      .setOngoing(running)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setCategory(Notification.CATEGORY_SERVICE)
    if (contentIntent != null) builder.setContentIntent(contentIntent)
    if (running) {
      val stopIntent = PendingIntent.getService(
        this,
        1,
        Intent(this, EveEngineService::class.java).setAction(ACTION_STOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      val icon = Icon.createWithResource(this, R.drawable.eve_notif)
      builder.addAction(Notification.Action.Builder(icon, "Zatrzymaj", stopIntent).build())
    }
    return builder.build()
  }

  private fun updateNotification(text: String, running: Boolean) {
    try {
      val nm = getSystemService(NotificationManager::class.java) ?: return
      nm.notify(NOTIFICATION_ID, buildNotification(text, running))
    } catch (_: Throwable) {
    }
  }

  private fun removeNotification() {
    try {
      val nm = getSystemService(NotificationManager::class.java)
      nm?.cancel(NOTIFICATION_ID)
    } catch (_: Throwable) {
    }
  }
}

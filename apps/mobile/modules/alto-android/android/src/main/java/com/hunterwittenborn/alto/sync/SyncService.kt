package com.hunterwittenborn.alto.sync

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import androidx.core.app.ServiceCompat

private const val CHECK_INTERVAL = 15 * 60 * 1000L
/** Unlocking the phone over and over doesn't check every time. */
private const val UNLOCK_INTERVAL = 60 * 1000L

/** `progress` is out of 1000, and null while nothing is being transferred. */
data class Status(val text: String, val progress: Int?)

/** Keeps Alto alive to sync, and wakes it when there may be something to do. */
class SyncService : Service() {
  private var lastCheck = 0L
  private lateinit var conditions: Conditions

  private val unlocked = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (SystemClock.elapsedRealtime() - lastCheck > UNLOCK_INTERVAL) check()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    ServiceCompat.startForeground(
      this, Notices.STATUS_ID, Notices.status(this, status), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
    )
    running = true
    waiting = Conditions.waitingFor(this)
    conditions = Conditions(this) { checkConditions(this) }
    registerReceiver(unlocked, IntentFilter(Intent.ACTION_USER_PRESENT))
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    check()
    return START_STICKY
  }

  private fun check() {
    lastCheck = SystemClock.elapsedRealtime()
    getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(
      AlarmManager.ELAPSED_REALTIME_WAKEUP, lastCheck + CHECK_INTERVAL, alarm(),
    )
    Work.begin(this, "check")
  }

  private fun alarm() = PendingIntent.getBroadcast(
    this, 0, Intent(this, StartReceiver::class.java), PendingIntent.FLAG_IMMUTABLE,
  )

  override fun onDestroy() {
    running = false
    getSystemService(AlarmManager::class.java).cancel(alarm())
    conditions.stop()
    unregisterReceiver(unlocked)
    super.onDestroy()
  }

  companion object {
    @Volatile private var running = false
    /** What syncing was last known to wait for. */
    private var waiting: Waiting? = null
    @Volatile private var status = Status("Starting…", null)

    fun intent(context: Context) = Intent(context, SyncService::class.java)

    fun start(context: Context) {
      try {
        context.startForegroundService(intent(context))
      } catch (e: IllegalStateException) {
        // Android doesn't let an app start one from the background just now. Opening Alto does.
        Log.w("AltoService", "Unable to start", e)
      }
    }

    /** Tell the engine if what syncing waits for changed: the connection, the battery or a setting. */
    @Synchronized
    fun checkConditions(context: Context) {
      val now = Conditions.waitingFor(context)
      // Without the service, nothing keeps `waiting` up to date.
      if (running && now == waiting) return
      waiting = now
      AltoModule.emitConditions()
      if (running) Work.begin(context, "change")
    }

    fun setStatus(context: Context, new: Status) {
      if (new == status) return
      status = new
      showStatus(context)
    }

    /** Also after Alto opens: Android drops what's posted before the user allows notifications. */
    fun showStatus(context: Context) {
      if (running) Notices.updateStatus(context, status)
    }
  }
}

/** After the phone starts, after an update, and for the periodic check. */
class StartReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val preferences = Preferences(context)
    if (!preferences[Preferences.ENABLED]) return
    if (intent.action == Intent.ACTION_BOOT_COMPLETED && !preferences["startOnBoot"]) return
    SyncService.start(context)
  }
}

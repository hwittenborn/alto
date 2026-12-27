package com.hunterwittenborn.alto.sync

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.provider.Settings
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.concurrent.thread

/** What Alto's JavaScript needs from Android. See `src/native.ts`. */
class AltoModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
  private val watchers = HashMap<Int, FolderWatcher>()
  private var nextWatcher = 1
  @Volatile private var allowedListener: AppOpsManager.OnOpChangedListener? = null

  override fun definition() = ModuleDefinition {
    Name("Alto")
    Events("onFileChange", "onConditionsChange", "onUpdateProgress")

    OnCreate { current = this@AltoModule }
    OnDestroy {
      stopWaiting()
      if (current === this@AltoModule) current = null
      synchronized(watchers) {
        watchers.values.forEach { it.close() }
        watchers.clear()
      }
    }

    Constant("homeDir") { Environment.getExternalStorageDirectory().path }
    Constant("deviceName") { "${Build.MANUFACTURER} ${Build.MODEL}" }

    // --- rclone

    Function("startRclone") {
      Rclone.start(context).let { mapOf("url" to it.url, "user" to it.user, "password" to it.password) }
    }

    // --- files

    AsyncFunction("stat") { path: String ->
      val file = File(path)
      if (file.exists()) mapOf("isDir" to file.isDirectory) else null
    }
    AsyncFunction("readTextFile") { path: String ->
      val file = File(path)
      if (file.exists()) file.readText() else null
    }
    AsyncFunction("writeTextFile") { path: String, content: String ->
      val file = File(path)
      file.parentFile?.mkdirs()
      // Written beside it and moved in place, so nobody reads half a file.
      val temporary = File("$path.alto-${System.nanoTime()}.tmp")
      temporary.writeText(content)
      if (!temporary.renameTo(file)) {
        temporary.delete()
        error("Unable to write $path")
      }
    }

    AsyncFunction("readGoogleClientFile") { since: Double ->
      Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        .listFiles { file -> file.name.matches(Regex("client_secret_.*\\.json")) && file.lastModified() > since }
        ?.maxByOrNull { it.lastModified() }
        ?.readText()
    }

    Function("watch") { path: String ->
      synchronized(watchers) {
        val id = nextWatcher++
        watchers[id] = FolderWatcher(File(path)) { changed ->
          sendEvent("onFileChange", mapOf("watcher" to id, "path" to changed))
          appContext.reactContext?.let { Work.begin(it, "change") }
        }
        id
      }
    }
    Function("unwatch") { id: Int -> synchronized(watchers) { watchers.remove(id) }?.close() }

    // --- syncing in the background

    Function("getWaitingFor") { Conditions.waitingFor(context) }
    Function("getSettings") {
      val preferences = Preferences(context)
      listOf("mobileData", "onlyCharging", "startOnBoot").associateWith { preferences[it] }
    }
    Function("setSetting") { name: String, value: Boolean ->
      Preferences(context)[name] = value
      SyncService.checkConditions(context)
    }
    /** `keep`: also after the phone or Alto restarts. */
    Function("setService") { run: Boolean, keep: Boolean ->
      Preferences(context)[Preferences.ENABLED] = keep
      if (run) SyncService.start(context) else context.stopService(SyncService.intent(context))
      Unit
    }
    Function("setStatus") { text: String, progress: Int? -> SyncService.setStatus(context, Status(text, progress)) }

    // --- notifications

    Function("showNotice") { id: String, channel: String, title: String, body: String, url: String ->
      Notices.show(context, id, channel, title, body, url)
    }
    Function("cancelNotice") { id: String -> Notices.cancel(context, id) }

    // --- signing in

    /** In a tab on top of Alto, where the browser has those ("Custom Tabs"): Android lets Alto come back from there. */
    Function("openSignIn") { url: String ->
      startOnTop(
        Intent(Intent.ACTION_VIEW, Uri.parse(url))
          .putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) }),
      )
    }
    Function("returnToAlto") { appContext.currentActivity?.let { it.runOnUiThread { bringBack(it) } } }

    // --- updating

    Function("canInstallUpdates") { context.packageManager.canRequestPackageInstalls() }
    Function("requestInstallUpdates") {
      returnOnceAllowed(Manifest.permission.REQUEST_INSTALL_PACKAGES) {
        context.packageManager.canRequestPackageInstalls()
      }
      openSettings(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
    }
    /** Resolves only if it wasn't installed: with why, or null if the user said no. */
    AsyncFunction("installUpdate") { url: String, promise: Promise ->
      thread(name = "alto-update") {
        try {
          Updater.install(
            context, url,
            progress = { sendEvent("onUpdateProgress", mapOf("progress" to it)) },
            ask = { askToInstall(again = false) },
            failed = { promise.resolve(it) },
          )
        } catch (e: Exception) {
          promise.reject("ERR_UPDATE", e.message ?: "The download failed.", e)
        }
      }
    }

    Function("askToInstall") { appContext.currentActivity?.runOnUiThread { askToInstall(again = true) } }

    // --- permissions

    Function("hasFilesAccess") { Environment.isExternalStorageManager() }
    Function("requestFilesAccess") {
      returnOnceAllowed(Manifest.permission.MANAGE_EXTERNAL_STORAGE) { Environment.isExternalStorageManager() }
      openSettings(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION)
    }
    // Also after Android's questions, such as the one about notifications.
    OnActivityEntersForeground {
      stopWaiting()
      SyncService.showStatus(context)
      appContext.currentActivity?.let { Updater.ask(it, again = false) }
    }
    Function("isUnrestricted") {
      context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
    }
    @SuppressLint("BatteryLife")
    Function("requestUnrestricted") { openSettings(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) }
  }

  /** Only while Alto is on screen: Android doesn't show it otherwise. Until then it waits for Alto to be opened. */
  private fun askToInstall(again: Boolean) {
    val activity = appContext.currentActivity ?: return
    val visible = (activity as LifecycleOwner).lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    if (visible) Updater.ask(activity, again)
  }

  private fun openSettings(action: String) {
    startOnTop(Intent(action, Uri.parse("package:${context.packageName}")))
  }

  private fun startOnTop(intent: Intent) {
    // On top of Alto where possible: Android only lets Alto come back by itself from there.
    val activity = appContext.currentActivity
    if (activity != null) activity.startActivity(intent)
    else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  /** Closes what was opened on top of Alto. */
  private fun bringBack(activity: Activity) {
    activity.startActivity(
      Intent(activity, activity.javaClass)
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
    )
  }

  /** Android's screens for these stay open after the switch is turned on. */
  private fun returnOnceAllowed(permission: String, allowed: () -> Boolean) {
    stopWaiting()
    val activity = appContext.currentActivity ?: return
    val op = AppOpsManager.permissionToOp(permission) ?: return
    val listener = AppOpsManager.OnOpChangedListener { _, _ ->
      activity.runOnUiThread {
        if (allowedListener == null || !allowed()) return@runOnUiThread
        stopWaiting()
        bringBack(activity)
      }
    }
    allowedListener = listener
    context.getSystemService(AppOpsManager::class.java).startWatchingMode(op, context.packageName, listener)
  }

  private fun stopWaiting() {
    allowedListener?.let { context.getSystemService(AppOpsManager::class.java).stopWatchingMode(it) }
    allowedListener = null
  }

  companion object {
    @Volatile private var current: AltoModule? = null

    fun emitConditions() {
      current?.sendEvent("onConditionsChange")
    }
  }
}

package com.hunterwittenborn.alto.sync

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Installs a newer Alto over this one. Android only accepts an APK signed with
 * the same key, so nothing else can take Alto's place, whatever is downloaded.
 * After it's done, Android closes Alto, and StartReceiver continues syncing.
 */
object Updater {
  private const val DONE = "com.hunterwittenborn.alto.UPDATE_DONE"
  private const val TIMEOUT = 30_000

  /** Android's question whether to install it, until that's answered. */
  private var question: Intent? = null
  private var asked = false

  /** Shows Android's question, if there is one. `again`: also when it was shown before. On the main thread. */
  fun ask(activity: Activity, again: Boolean) {
    val intent = question ?: return
    if (asked && !again) return
    asked = true
    activity.startActivity(intent)
  }

  /**
   * Downloads the APK and hands it to Android. `progress` is the download's, from 0 to 1.
   * `ask` is called when Android has a question for the user first (see `ask` above), and
   * `failed` if it isn't installed, with null if the user said no.
   */
  fun install(
    context: Context, url: String, progress: (Double) -> Unit, ask: () -> Unit, failed: (String?) -> Unit,
  ) {
    val installer = context.packageManager.packageInstaller
    // What an earlier try left behind.
    installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }

    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val id = installer.createSession(params)
    try {
      installer.openSession(id).use { session ->
        download(url, session, progress)
        listen(context, id, ask, failed)
        val done = PendingIntent.getBroadcast(
          context, id, Intent(DONE).setPackage(context.packageName),
          // Android adds the outcome to it.
          PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0,
        )
        session.commit(done.intentSender)
      }
    } catch (e: Exception) {
      runCatching { installer.abandonSession(id) }
      throw e
    }
  }

  private fun download(url: String, session: PackageInstaller.Session, progress: (Double) -> Unit) {
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = TIMEOUT
    connection.readTimeout = TIMEOUT
    try {
      if (connection.responseCode != HttpURLConnection.HTTP_OK) {
        throw IOException("The download failed (${connection.responseCode}).")
      }
      val size = connection.contentLengthLong
      session.openWrite("alto.apk", 0, size).use { output ->
        connection.inputStream.use { input ->
          val buffer = ByteArray(1 shl 16)
          var done = 0L
          var shown = 0L
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            done += read
            // Every percent is plenty.
            if (size > 0 && (done - shown) * 100 >= size) {
              shown = done
              progress(done.toDouble() / size)
            }
          }
          if (size > 0 && done != size) throw IOException("The download was cut short.")
        }
        session.fsync(output)
      }
      progress(1.0)
    } finally {
      connection.disconnect()
    }
  }

  private fun listen(context: Context, id: Int, ask: () -> Unit, failed: (String?) -> Unit) {
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(received: Context, intent: Intent) {
        if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != id) return
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
          PackageInstaller.STATUS_PENDING_USER_ACTION -> {
            @Suppress("DEPRECATION")
            question = intent.getParcelableExtra(Intent.EXTRA_INTENT)
            asked = false
            return ask()
          }
          PackageInstaller.STATUS_SUCCESS -> Unit
          PackageInstaller.STATUS_FAILURE_ABORTED -> failed(null)
          else -> failed(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Android didn't install it.")
        }
        question = null
        context.unregisterReceiver(this)
      }
    }
    val filter = IntentFilter(DONE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      // Older versions have no such flag. The session's id is checked, and all this can do is show an error.
      context.registerReceiver(receiver, filter)
    }
  }
}

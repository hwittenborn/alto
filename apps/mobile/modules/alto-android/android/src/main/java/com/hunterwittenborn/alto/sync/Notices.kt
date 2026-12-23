package com.hunterwittenborn.alto.sync

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

/** Alto's notifications, each kind in a channel the user can turn off. */
object Notices {
  const val STATUS_ID = 1
  private const val STATUS = "status"

  fun createChannels(context: Context) {
    fun channel(id: String, name: String, description: String, importance: Int) =
      NotificationChannel(id, name, importance).also {
        it.description = description
        it.setShowBadge(id != STATUS)
      }
    manager(context).createNotificationChannels(
      listOf(
        channel(STATUS, "Sync status", "Shows that Alto is running", NotificationManager.IMPORTANCE_LOW),
        channel(
          "conflicts", "Conflicts", "A file was changed in both places", NotificationManager.IMPORTANCE_DEFAULT,
        ),
        channel(
          "deletions", "Large deletions", "Many files are about to be deleted", NotificationManager.IMPORTANCE_HIGH,
        ),
        channel(
          "sign-in", "Sign-in problems", "An account can't be reached any more", NotificationManager.IMPORTANCE_DEFAULT,
        ),
      ),
    )
  }

  fun status(context: Context, status: Status): Notification {
    val syncNow = PendingIntent.getService(
      context, 1, SyncService.intent(context), PendingIntent.FLAG_IMMUTABLE,
    )
    return Notification.Builder(context, STATUS)
      .setSmallIcon(R.drawable.alto_notification)
      .setContentTitle(status.text)
      .setContentIntent(open(context, "alto:///"))
      .addAction(Notification.Action.Builder(null, "Sync now", syncNow).build())
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .apply {
        status.progress?.let {
          setProgress(1000, it, false)
          setSubText("${it / 10}%")
        }
      }
      .build()
  }

  fun show(context: Context, id: String, channel: String, title: String, body: String, url: String) {
    val notification = Notification.Builder(context, channel)
      .setSmallIcon(R.drawable.alto_notification)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setContentIntent(open(context, url))
      .setAutoCancel(true)
      .build()
    manager(context).notify(id, 0, notification)
  }

  fun cancel(context: Context, id: String) = manager(context).cancel(id, 0)

  fun updateStatus(context: Context, status: Status) = manager(context).notify(STATUS_ID, status(context, status))

  private fun open(context: Context, url: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context, url.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)
}

package com.hunterwittenborn.alto.sync

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener

/** The longest the phone is kept awake for one piece of work. A longer sync carries on at the next wake-up. */
private const val MAX_AWAKE = 60 * 60 * 1000L

/**
 * Runs the engine while the app isn't on screen. React Native stops timers
 * then, except during a headless task, so the engine only runs (and the phone
 * is only kept awake) from `begin` until it has nothing left to do.
 */
object Work : HeadlessJsTaskEventListener {
  private val main = Handler(Looper.getMainLooper())
  private val wakeLock by lazy {
    app.getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alto:sync")
      .apply { setReferenceCounted(false) }
  }
  private var busy = false
  /** Asked for while the running task may be finishing already. */
  private var next: String? = null
  private lateinit var app: Context

  /** `reason` is "check" to look at everything, or "change" for something the engine has been told already. */
  fun begin(context: Context, reason: String) {
    app = context.applicationContext
    main.post {
      // Again for each reason, so a long run with new work in it isn't cut short.
      wakeLock.acquire(MAX_AWAKE)
      if (busy) {
        if (next != "check") next = reason
      } else {
        start(reason)
      }
    }
  }

  private fun start(reason: String) {
    busy = true
    val host = checkNotNull((app as ReactApplication).reactHost)
    val context = host.currentReactContext
    if (context != null) return run(context, reason)
    host.addReactInstanceEventListener(object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        host.removeReactInstanceEventListener(this)
        main.post { run(context, reason) }
      }
    })
    host.start()
  }

  private fun run(context: ReactContext, reason: String) {
    val tasks = HeadlessJsTaskContext.getInstance(context)
    tasks.addTaskEventListener(this)
    val data = Arguments.createMap().apply { putString("reason", reason) }
    tasks.startTask(HeadlessJsTaskConfig("AltoWork", data, 0, true))
  }

  override fun onHeadlessJsTaskStart(taskId: Int) = Unit

  override fun onHeadlessJsTaskFinish(taskId: Int) {
    main.post {
      busy = false
      val reason = next
      next = null
      if (reason != null) start(reason) else wakeLock.release()
    }
  }
}

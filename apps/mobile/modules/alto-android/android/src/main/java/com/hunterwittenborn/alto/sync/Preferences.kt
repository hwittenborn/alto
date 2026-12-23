package com.hunterwittenborn.alto.sync

import android.content.Context

/** Settings the service needs before any JavaScript runs. All are off at first, except for "startOnBoot". */
class Preferences(context: Context) {
  private val store = context.getSharedPreferences("alto", Context.MODE_PRIVATE)

  operator fun get(key: String) = store.getBoolean(key, key == "startOnBoot")
  operator fun set(key: String, value: Boolean) = store.edit().putBoolean(key, value).apply()

  companion object {
    /** Whether there's anything to sync, so whether the service should run. */
    const val ENABLED = "enabled"
  }
}

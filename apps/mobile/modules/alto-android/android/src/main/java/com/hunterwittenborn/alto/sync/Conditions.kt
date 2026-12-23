package com.hunterwittenborn.alto.sync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Environment

/** Whether the phone is somewhere the user wants Alto to sync. */
class Conditions(private val context: Context, private val onChange: () -> Unit) {
  private val connectivity = context.getSystemService(ConnectivityManager::class.java)

  private val network = object : ConnectivityManager.NetworkCallback() {
    override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = onChange()
    override fun onLost(network: Network) = onChange()
  }
  private val power = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = onChange()
  }

  init {
    connectivity.registerDefaultNetworkCallback(network)
    context.registerReceiver(
      power,
      IntentFilter().apply {
        addAction(Intent.ACTION_POWER_CONNECTED)
        addAction(Intent.ACTION_POWER_DISCONNECTED)
      },
    )
  }

  fun stop() {
    connectivity.unregisterNetworkCallback(network)
    context.unregisterReceiver(power)
  }

  companion object {
    /**
     * What syncing waits for, or null when it can go ahead. Access to files
     * matters most: without it, folders look empty, as if everything in them
     * had been deleted.
     */
    fun waitingFor(context: Context): String? {
      val mounted = Environment.getExternalStorageState() == Environment.MEDIA_MOUNTED
      if (!mounted || !Environment.isExternalStorageManager()) return "Alto needs access to your files"
      val preferences = Preferences(context)
      val connectivity = context.getSystemService(ConnectivityManager::class.java)
      val network = connectivity.activeNetwork?.let(connectivity::getNetworkCapabilities) ?: return "Waiting for a connection"
      if (!preferences["mobileData"] && network.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "Waiting for Wi-Fi"
      if (preferences["onlyCharging"]) {
        val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        if (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) == 0) return "Waiting for the charger"
      }
      return null
    }
  }
}

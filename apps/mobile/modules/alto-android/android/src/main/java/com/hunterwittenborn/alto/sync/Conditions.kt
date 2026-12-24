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
import android.os.PowerManager

/** What syncing waits for. `skippable`: not when someone taps "Sync now". */
data class Waiting(val reason: String, val skippable: Boolean = false)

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
        addAction(Intent.ACTION_BATTERY_LOW)
        addAction(Intent.ACTION_BATTERY_OKAY)
        addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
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
    fun waitingFor(context: Context): Waiting? {
      val mounted = Environment.getExternalStorageState() == Environment.MEDIA_MOUNTED
      if (!mounted || !Environment.isExternalStorageManager()) return Waiting("Alto needs access to your files")
      val preferences = Preferences(context)
      val connectivity = context.getSystemService(ConnectivityManager::class.java)
      val network = connectivity.activeNetwork?.let(connectivity::getNetworkCapabilities)
        ?: return Waiting("Waiting for a connection")
      if (!preferences["mobileData"]) {
        if (network.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return Waiting("Waiting for Wi-Fi")
        // Most VPNs count as metered on any network, so that says nothing about the Wi-Fi under one.
        val metered = !network.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        if (metered && !network.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
          return Waiting("Waiting for Wi-Fi that isn’t metered")
        }
      }
      if (!preferences["roaming"] && !network.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING)) {
        return Waiting("Waiting for roaming to end")
      }
      val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      if (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) == 0) {
        if (preferences["onlyCharging"]) return Waiting("Waiting for the charger")
        if (preferences["pauseOnLowBattery"]) {
          if (battery.getBooleanExtra(BatteryManager.EXTRA_BATTERY_LOW, false)) {
            return Waiting("Waiting for the battery to charge", skippable = true)
          }
          if (context.getSystemService(PowerManager::class.java).isPowerSaveMode) {
            return Waiting("Waiting for Battery Saver to be turned off", skippable = true)
          }
        }
      }
      return null
    }
  }
}

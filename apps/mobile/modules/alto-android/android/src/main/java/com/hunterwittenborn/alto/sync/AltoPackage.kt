package com.hunterwittenborn.alto.sync

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import com.facebook.react.ReactApplication
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import okhttp3.Dispatcher

class AltoPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        // Each running transfer is an open request to rclone. OkHttp's usual
        // limit of 5 per host would leave none to ask about their progress.
        OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory {
          OkHttpClientProvider.createClientBuilder(application)
            .dispatcher(Dispatcher().apply { maxRequestsPerHost = 64 })
            .build()
        })
        Notices.createChannels(application)
      }
    })

  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      // The background service keeps JavaScript running without a screen, and
      // React Native only hears of a switch between light and dark through one.
      // Without this, a new screen is half in the old colors.
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        (activity.application as? ReactApplication)?.reactHost?.onConfigurationChanged(activity)
      }
    })
}

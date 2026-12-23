package com.hunterwittenborn.alto.sync

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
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
}

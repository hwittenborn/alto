package com.hunterwittenborn.alto.sync

import android.content.Context
import android.os.Process as AndroidProcess
import android.util.Log
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import java.security.SecureRandom
import kotlin.concurrent.thread

private const val TAG = "AltoRclone"
private const val MAX_LOG = 1_000_000L
/** Doubled with each failure in a row, up to 32 seconds. */
private const val RESTART_DELAY = 500L

/**
 * The rclone daemon: one per process, on a random port of the phone itself,
 * protected by a random password. If it stops it's started again behind the
 * same address, so whoever talks to it only sees a few requests fail.
 */
object Rclone {
  class Endpoint(val url: String, val user: String, val password: String)

  private var endpoint: Endpoint? = null

  @Synchronized
  fun start(context: Context): Endpoint {
    endpoint?.let { return it }
    val app = context.applicationContext
    val binary = File(app.applicationInfo.nativeLibraryDir, "librclone.so")
    check(binary.canExecute()) { "rclone is missing from this installation of Alto." }
    stopLeftovers()

    val port = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
    val password = ByteArray(24).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
    val started = Endpoint("http://127.0.0.1:$port/", "alto", password)
    val program = command(app, binary, port, started)
    val first = launch(app, program)
    endpoint = started
    thread(name = "rclone", isDaemon = true) { keepRunning(app, program, first) }
    return started
  }

  private fun command(context: Context, binary: File, port: Int, endpoint: Endpoint): ProcessBuilder {
    val home = File(context.filesDir, "rclone").apply { mkdirs() }
    val builder = ProcessBuilder(
      binary.path,
      "rcd",
      "--rc-addr=127.0.0.1:$port",
      "--config=${File(home, "rclone.conf").path}",
      "--cache-dir=${File(context.cacheDir, "rclone").path}",
      // Finished async jobs (e.g. OAuth logins) must stay queryable for a while.
      "--rc-job-expire-duration=10m",
      // Progress moves by a chunk at a time, and seems stuck with Dropbox's default of 48 MB.
      "--dropbox-chunk-size=8M",
      "--use-json-log",
      "--log-level=NOTICE",
    )
    builder.environment().apply {
      put("HOME", home.path)
      put("TMPDIR", context.cacheDir.path)
      put("RCLONE_RC_USER", endpoint.user)
      put("RCLONE_RC_PASS", endpoint.password)
    }
    return builder.redirectErrorStream(true)
  }

  private fun launch(context: Context, program: ProcessBuilder): Process {
    val log = File(File(context.filesDir, "logs").apply { mkdirs() }, "rclone.log")
    if (log.length() > MAX_LOG) log.renameTo(File(log.path + ".old"))
    return program.redirectOutput(ProcessBuilder.Redirect.appendTo(log)).start()
  }

  private fun keepRunning(context: Context, program: ProcessBuilder, first: Process) {
    var process: Process? = first
    var failures = 0
    while (true) {
      val began = System.nanoTime()
      val code = process?.waitFor()
      failures = if (System.nanoTime() - began > 60_000_000_000L) 1 else failures + 1
      Log.w(TAG, "rclone stopped (exit code $code)")
      Thread.sleep(RESTART_DELAY shl minOf(failures, 6))
      process = try {
        launch(context, program)
      } catch (e: Exception) {
        Log.e(TAG, "Unable to restart rclone", e)
        null
      }
    }
  }

  /** Stop an rclone that outlived the app's previous process: two would write the same config. */
  private fun stopLeftovers() {
    // Android only shows an app its own processes here.
    for (entry in File("/proc").listFiles().orEmpty()) {
      val pid = entry.name.toIntOrNull() ?: continue
      if (pid == AndroidProcess.myPid()) continue
      val command = try {
        File(entry, "cmdline").readText().split('\u0000')
      } catch (_: Exception) {
        continue
      }
      if (command.firstOrNull()?.endsWith("/librclone.so") == true) AndroidProcess.killProcess(pid)
    }
  }
}

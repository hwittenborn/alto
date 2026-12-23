package com.hunterwittenborn.alto.sync

import android.os.FileObserver
import android.os.Handler
import android.os.HandlerThread
import java.io.File

private const val EVENTS =
  FileObserver.CREATE or FileObserver.CLOSE_WRITE or FileObserver.DELETE or FileObserver.MOVED_FROM or
    FileObserver.MOVED_TO or FileObserver.DELETE_SELF or FileObserver.MOVE_SELF
private const val IS_DIR = 0x40000000

/** rclone writes downloads to these first. */
private val PARTIAL = Regex("""\.[0-9a-z]{6,}\.partial$""", RegexOption.IGNORE_CASE)

/** Reports what changes in a folder and everything inside it, by path relative to it ("" for itself). */
class FolderWatcher(private val root: File, private val onChange: (String) -> Unit) {
  private val observers = HashMap<String, FileObserver>()
  private var closed = false

  init {
    handler.post { watch("") }
  }

  fun close() {
    handler.post {
      closed = true
      observers.values.forEach { it.stopWatching() }
      observers.clear()
    }
  }

  private fun watch(relative: String) {
    if (closed || observers.containsKey(relative)) return
    val dir = if (relative.isEmpty()) root else File(root, relative)
    val observer = object : FileObserver(dir, EVENTS) {
      override fun onEvent(event: Int, name: String?) {
        handler.post { handle(relative, event, name) }
      }
    }
    observer.startWatching()
    observers[relative] = observer
    dir.listFiles { file -> file.isDirectory }?.forEach { watch(join(relative, it.name)) }
  }

  private fun unwatch(relative: String) {
    val inside = "$relative/"
    observers.keys.filter { it == relative || it.startsWith(inside) }.forEach { observers.remove(it)?.stopWatching() }
  }

  private fun handle(relative: String, event: Int, name: String?) {
    if (closed) return
    if (name == null) {
      if (relative.isEmpty() && event and (FileObserver.DELETE_SELF or FileObserver.MOVE_SELF) != 0) onChange("")
      return
    }
    if (PARTIAL.containsMatchIn(name)) return
    val path = join(relative, name)
    if (event and IS_DIR != 0) {
      if (event and (FileObserver.DELETE or FileObserver.MOVED_FROM) != 0) unwatch(path)
      if (event and (FileObserver.CREATE or FileObserver.MOVED_TO) != 0) watch(path)
    }
    onChange(path)
  }

  private fun join(parent: String, name: String) = if (parent.isEmpty()) name else "$parent/$name"

  private companion object {
    val handler = Handler(HandlerThread("AltoWatcher").apply { start() }.looper)
  }
}

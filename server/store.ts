import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { emptyRouter, type MemoryFile, type RouterData } from "./memory.ts"

export { RouterMemory, parseLabel } from "./memory.ts"

interface FileShape {
  version: 1
  routers: Record<string, RouterData>
}

/** lastSeen of online clients changes on every poll; only write that to disk this often */
const LAST_SEEN_FLUSH = 5 * 60_000

/** One JSON file shared by every router the server talks to. `path` null = memory only. */
export class DataFile implements MemoryFile {
  private data: FileShape = { version: 1, routers: {} }
  private timer?: NodeJS.Timeout
  private lazyDirty = false
  private lastWrite = 0
  readonly persistent: boolean

  constructor(private path: string | null) {
    this.persistent = false
    if (!path) return
    try {
      mkdirSync(dirname(path), { recursive: true })
      try {
        const parsed = JSON.parse(readFileSync(path, "utf8")) as FileShape
        if (parsed?.version === 1 && parsed.routers && typeof parsed.routers === "object") this.data = parsed
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`[store] could not read ${path}, starting empty:`, (err as Error).message)
      }
      // Fail early if the folder is read-only, instead of losing edits later.
      writeFileSync(`${path}.tmp`, JSON.stringify(this.data))
      renameSync(`${path}.tmp`, path)
      this.persistent = true
      console.log(`[store] saving names, notes and known clients to ${path}`)
    } catch (err) {
      console.warn(`[store] ${path} is not writable; names and notes will be lost on restart:`, (err as Error).message)
      this.path = null
    }
  }

  router(key: string): RouterData {
    const r = (this.data.routers[key] ??= emptyRouter())
    r.clients ??= {}
    r.nodes ??= {}
    r.known ??= {}
    return r
  }

  /** `lazy` changes (lastSeen ticks) are batched; user edits are written within a second. */
  changed(lazy = false) {
    if (!this.path) return
    if (lazy) {
      this.lazyDirty = true
      // Never push back a pending write: polls arrive faster than the delay.
      if (this.timer || Date.now() - this.lastWrite < LAST_SEEN_FLUSH) return
      this.timer = setTimeout(() => this.flush(), 5_000)
    } else {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.flush(), 500)
    }
    this.timer.unref()
  }

  flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.path) return
    try {
      writeFileSync(`${this.path}.tmp`, JSON.stringify(this.data, null, 1))
      renameSync(`${this.path}.tmp`, this.path)
      this.lastWrite = Date.now()
      this.lazyDirty = false
    } catch (err) {
      console.error("[store] write failed:", (err as Error).message)
    }
  }

  /** Called on shutdown so batched lastSeen updates are not lost. */
  flushIfDirty() {
    if (this.lazyDirty) this.flush()
  }
}


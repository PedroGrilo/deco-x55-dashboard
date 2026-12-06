import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import type { Client, LabelUpdate, Overview } from "../shared/types.ts"

/**
 * Things the Deco cannot keep for us: custom names, notes and the clients it has
 * seen before (the router only lists who is online right now).
 */
interface Label {
  name?: string
  note?: string
}

interface Known {
  name: string
  ip: string
  connectionType: string
  network: string
  clientType: string
  wired: boolean
  nodeMac?: string
  firstSeen: number
  lastSeen: number
}

interface RouterData {
  clients: Record<string, Label>
  nodes: Record<string, Label>
  known: Record<string, Known>
}

interface FileShape {
  version: 1
  routers: Record<string, RouterData>
}

const MAX_KNOWN = 2000
const DAY = 86_400_000
/** lastSeen of online clients changes on every poll; only write that to disk this often */
const LAST_SEEN_FLUSH = 5 * 60_000

const emptyRouter = (): RouterData => ({ clients: {}, nodes: {}, known: {} })

/** One JSON file shared by every router the server talks to. `path` null = memory only. */
export class DataFile {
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

const CONTROL = /[\u0000-\u001f\u007f]/
const NOTE_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/

/** Validates a LabelUpdate body; returns null when it is malformed. */
export function parseLabel(body: Record<string, unknown>): LabelUpdate | null {
  const out: LabelUpdate = {}
  if ("name" in body) {
    const v = body.name
    if (v === null || v === "") out.name = null
    else if (typeof v === "string" && v.trim().length <= 64 && !CONTROL.test(v)) out.name = v.trim() || null
    else return null
  }
  if ("note" in body) {
    const v = body.note
    if (v === null || v === "") out.note = null
    else if (typeof v === "string" && v.length <= 500 && !NOTE_CONTROL.test(v)) out.note = v.trim() || null
    else return null
  }
  return "name" in out || "note" in out ? out : null
}

/** Per-router view on the data file, applied to every overview the server returns. */
export class RouterMemory {
  constructor(
    private file: DataFile,
    private key: string,
    private forgetAfterDays: number,
  ) {}

  private get r() {
    return this.file.router(this.key)
  }

  /** Returns a copy of the overview with remembered clients and custom names added. */
  apply(src: Overview): Overview {
    const r = this.r
    const now = Date.now()
    const o: Overview = { ...src, clients: src.clients.map((c) => ({ ...c })), nodes: src.nodes.map((n) => ({ ...n })) }

    let added = false
    for (const c of o.clients) {
      if (!c.online) continue
      const k = r.known[c.mac]
      if (!k) added = true
      r.known[c.mac] = {
        name: c.name,
        ip: c.ip,
        connectionType: c.connectionType,
        network: c.network,
        clientType: c.clientType,
        wired: c.wired,
        nodeMac: c.nodeMac,
        firstSeen: k?.firstSeen ?? now,
        lastSeen: now,
      }
    }

    // Expire clients that have been away for too long, and keep the list bounded.
    const listed = new Set(o.clients.map((c) => c.mac))
    let removed = false
    const cutoff = now - this.forgetAfterDays * DAY
    for (const [mac, k] of Object.entries(r.known)) {
      if (!listed.has(mac) && this.forgetAfterDays > 0 && k.lastSeen < cutoff) {
        delete r.known[mac]
        removed = true
      }
    }
    const entries = Object.entries(r.known)
    if (entries.length > MAX_KNOWN) {
      entries.sort((a, b) => a[1].lastSeen - b[1].lastSeen)
      for (const [mac] of entries.slice(0, entries.length - MAX_KNOWN)) delete r.known[mac]
      removed = true
    }

    for (const [mac, k] of Object.entries(r.known)) {
      if (listed.has(mac)) continue
      const offline: Client = {
        mac,
        name: k.name,
        ip: k.ip,
        online: false,
        connectionType: k.connectionType,
        network: k.network,
        clientType: k.clientType,
        wired: k.wired,
        upSpeed: 0,
        downSpeed: 0,
        nodeMac: k.nodeMac,
        lastSeen: k.lastSeen,
      }
      o.clients.push(offline)
    }
    for (const c of o.clients) if (!c.online && c.lastSeen === undefined && r.known[c.mac]) c.lastSeen = r.known[c.mac].lastSeen

    for (const c of o.clients) {
      const l = r.clients[c.mac]
      if (l?.name && l.name !== c.name) {
        c.routerName = c.name
        c.name = l.name
      }
      if (l?.note) c.note = l.note
    }
    for (const n of o.nodes) {
      const l = r.nodes[n.mac]
      if (l?.name && l.name !== n.name) {
        n.routerName = n.name
        n.name = l.name
      }
      if (l?.note) n.note = l.note
    }

    this.file.changed(!added && !removed)
    return o
  }

  /** Events are recorded with the name at the time; show today's custom name instead. */
  relabelEvents(o: Overview): Overview {
    const r = this.r
    if (o.events) {
      o.events = o.events.map((e) => {
        const name = e.mac ? (r.clients[e.mac]?.name ?? r.nodes[e.mac]?.name) : undefined
        return name ? { ...e, name } : e
      })
    }
    return o
  }

  private label(map: Record<string, Label>, mac: string, u: LabelUpdate) {
    const l = { ...map[mac] }
    if (u.name !== undefined) l.name = u.name ?? undefined
    if (u.note !== undefined) l.note = u.note ?? undefined
    if (!l.name && !l.note) delete map[mac]
    else map[mac] = { ...(l.name ? { name: l.name } : {}), ...(l.note ? { note: l.note } : {}) }
    this.file.changed()
  }

  labelClient(mac: string, u: LabelUpdate) {
    this.label(this.r.clients, mac, u)
  }

  labelNode(mac: string, u: LabelUpdate) {
    this.label(this.r.nodes, mac, u)
  }

  /** Forgets offline clients (name and note included). Online ones are skipped: they would come straight back. */
  forget(macs: string[] | undefined, online: Set<string>): number {
    const r = this.r
    const targets = macs ?? Object.keys(r.known)
    let n = 0
    for (const mac of targets) {
      if (online.has(mac)) continue
      if (r.known[mac] || r.clients[mac]) n++
      delete r.known[mac]
      delete r.clients[mac]
    }
    if (n) this.file.changed()
    return n
  }
}

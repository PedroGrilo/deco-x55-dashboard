import type { Client, LabelUpdate, Overview, SpeedTestResult, SpeedTestState } from "../shared/types.ts"
import { defaultNotify, type NotifyStore } from "../shared/notify.ts"

// No Node imports: the static demo build runs this in the browser.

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

export interface RouterData {
  clients: Record<string, Label>
  nodes: Record<string, Label>
  known: Record<string, Known>
  /** e-mail of the TP-Link account that owns the router (its local app channel logs in with it) */
  account?: string
  /** speed test results the dashboard has seen (the router only keeps its last one here) */
  speedTests?: SpeedTestResult[]
  /** alert channels and what to send (see shared/notify.ts) */
  notify?: NotifyStore
  /** when the dashboard first read this router's clients: those were already there, not "new" */
  since?: number
}

const MAX_SPEED_TESTS = 100

export const emptyRouter = (): RouterData => ({ clients: {}, nodes: {}, known: {} })

/** Where RouterMemory keeps its data: the JSON file on the server, plain memory in the static demo. */
export interface MemoryFile {
  router(key: string): RouterData
  changed(lazy?: boolean): void
}

const MAX_KNOWN = 2000
const DAY = 86_400_000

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
    private file: MemoryFile,
    private key: string,
    private forgetAfterDays: number,
  ) {}

  private get r() {
    return this.file.router(this.key)
  }

  /** Clients seen for the first time (or after being forgotten) since the last call. */
  private fresh: Client[] = []
  takeFresh(): Client[] {
    return this.fresh.splice(0, this.fresh.length)
  }

  get notify(): NotifyStore {
    return this.r.notify ?? defaultNotify()
  }

  setNotify(s: NotifyStore, lazy = false) {
    this.r.notify = s
    this.file.changed(lazy)
  }

  /** When the remembered list was first filled (older data files: the earliest first sighting). */
  get since(): number {
    const r = this.r
    if (r.since) return r.since
    const first = Object.values(r.known).map((k) => k.firstSeen)
    return first.length ? Math.min(...first) : Date.now()
  }

  /** Every remembered client, for the weekly report. */
  knownList(): { name: string; firstSeen: number; lastSeen: number }[] {
    const r = this.r
    return Object.entries(r.known).map(([mac, k]) => ({ name: r.clients[mac]?.name ?? k.name, firstSeen: k.firstSeen, lastSeen: k.lastSeen }))
  }

  /** Returns a copy of the overview with remembered clients and custom names added. */
  apply(src: Overview): Overview {
    const r = this.r
    const now = Date.now()
    const o: Overview = { ...src, clients: src.clients.map((c) => ({ ...c })), nodes: src.nodes.map((n) => ({ ...n })) }

    let added = false
    // The very first read fills the list: those are not "new" devices.
    const hadKnown = Object.keys(r.known).length > 0
    for (const c of o.clients) {
      if (!c.online) continue
      const k = r.known[c.mac]
      if (!k) {
        added = true
        if (hadKnown && this.fresh.length < 50) this.fresh.push({ ...c })
      }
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

    if (added && !hadKnown) r.since = now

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

  get account(): string | undefined {
    return this.r.account
  }

  set account(email: string | undefined) {
    if (email) this.r.account = email
    else delete this.r.account
    this.file.changed()
  }

  /** Adds the router's latest result to the history (once) and returns the state with it. */
  speedTests(s: Omit<SpeedTestState, "history">): SpeedTestState {
    const r = this.r
    const list = r.speedTests ?? []
    if (s.latest && !list.some((x) => x.at === s.latest!.at)) {
      r.speedTests = [...list, s.latest].sort((a, b) => a.at - b.at).slice(-MAX_SPEED_TESTS)
      this.file.changed()
    }
    return { ...s, history: [...(r.speedTests ?? [])] }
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

import type { LatencyInfo, NetEvent, NetEventType, Overview } from "../shared/types.ts"

// No Node imports: the static demo build runs this in the browser.

// ---- Per-router tracker: events and estimated usage ------------------------

const MAX_EVENTS = 300

export class Tracker {
  constructor(private latency: () => LatencyInfo | null = () => null) {}

  private since = Date.now()
  private lastAt = 0
  private nextId = 1
  private events: NetEvent[] = []
  private usage = new Map<string, { down: number; up: number }>()
  private clientsOnline: Map<string, string> | null = null
  private nodesOnline: Map<string, boolean> | null = null
  private wanUp: boolean | null = null

  private push(type: NetEventType, name: string, mac?: string, detail?: string) {
    this.events.push({ id: this.nextId++, t: Date.now(), type, name, mac, detail })
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS)
  }

  clearEvents() {
    this.events = []
  }

  /** Enriches a fresh overview in place. Safe to call once per fetched snapshot. */
  apply(o: Overview): Overview {
    if (o.fetchedAt !== this.lastAt) {
      const dt = this.lastAt ? Math.min((o.fetchedAt - this.lastAt) / 1000, 60) : 0
      this.lastAt = o.fetchedAt

      const nodeName = (mac?: string) => o.nodes.find((n) => n.mac === mac)?.name
      const online = new Map(o.clients.filter((c) => c.online).map((c) => [c.mac, c.name]))
      if (this.clientsOnline) {
        for (const c of o.clients) {
          if (c.online && !this.clientsOnline.has(c.mac)) this.push("client_join", c.name, c.mac, nodeName(c.nodeMac))
        }
        for (const [mac, name] of this.clientsOnline) if (!online.has(mac)) this.push("client_leave", name, mac)
      }
      this.clientsOnline = online

      const nodes = new Map(o.nodes.map((n) => [n.mac, n.online]))
      if (this.nodesOnline) {
        for (const n of o.nodes) {
          const was = this.nodesOnline.get(n.mac)
          if (was !== undefined && was !== n.online) this.push(n.online ? "node_up" : "node_down", n.name, n.mac)
        }
      }
      this.nodesOnline = nodes

      if (o.wan) {
        if (this.wanUp !== null && this.wanUp !== o.wan.connected) this.push(o.wan.connected ? "wan_up" : "wan_down", "Internet", undefined, o.wan.ip)
        this.wanUp = o.wan.connected
      }

      for (const c of o.clients) {
        if (!c.online) continue
        const u = this.usage.get(c.mac) ?? { down: 0, up: 0 }
        u.down += c.downSpeed * dt
        u.up += c.upSpeed * dt
        this.usage.set(c.mac, u)
      }
    }

    for (const c of o.clients) {
      const u = this.usage.get(c.mac)
      c.usageDown = Math.round(u?.down ?? 0)
      c.usageUp = Math.round(u?.up ?? 0)
    }
    for (const n of o.nodes) {
      const mine = o.clients.filter((c) => c.online && c.nodeMac === n.mac)
      n.downSpeed = mine.reduce((s, c) => s + c.downSpeed, 0)
      n.upSpeed = mine.reduce((s, c) => s + c.upSpeed, 0)
    }
    o.trackingSince = this.since
    o.events = this.events.slice(-100).reverse()
    o.latency = this.latency()
    return o
  }
}

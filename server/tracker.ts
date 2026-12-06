import { connect } from "node:net"
import type { LatencyInfo } from "../shared/types.ts"
import { Tracker as BaseTracker } from "./events.ts"

// ---- Internet latency (shared by every session) -----------------------------
// TCP connect time to well-known hosts is a privilege-free stand-in for ping.

const TARGETS = (process.env.LATENCY_TARGETS ?? "1.1.1.1:443,8.8.8.8:443")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .slice(0, 4)
const SAMPLE_EVERY = 20_000
const MAX_LATENCY_SAMPLES = 180

let latest: LatencyInfo["targets"] = TARGETS.map((host) => ({ host, ms: null }))
let history: LatencyInfo["history"] = []
let lastSample = 0
let sampling = false

function tcpPing(target: string, timeout = 2500): Promise<number | null> {
  const idx = target.lastIndexOf(":")
  const host = idx > 0 ? target.slice(0, idx) : target
  const port = idx > 0 ? Number(target.slice(idx + 1)) || 443 : 443
  return new Promise((resolve) => {
    const start = performance.now()
    const socket = connect({ host, port })
    const done = (ms: number | null) => {
      socket.destroy()
      resolve(ms)
    }
    socket.setTimeout(timeout, () => done(null))
    socket.once("connect", () => done(Math.round((performance.now() - start) * 10) / 10))
    socket.once("error", () => done(null))
  })
}

/** Kicks off a measurement when the last one is stale; never blocks the caller. */
export function latency(): LatencyInfo | null {
  if (!TARGETS.length) return null
  const now = Date.now()
  if (!sampling && now - lastSample > SAMPLE_EVERY) {
    sampling = true
    lastSample = now
    Promise.all(TARGETS.map((t) => tcpPing(t)))
      .then((results) => {
        latest = TARGETS.map((host, i) => ({ host, ms: results[i] }))
        const ok = results.filter((r): r is number => r !== null)
        history = [...history.slice(-(MAX_LATENCY_SAMPLES - 1)), { t: Date.now(), ms: ok.length ? Math.min(...ok) : null }]
      })
      .finally(() => (sampling = false))
  }
  return { targets: latest, history }
}

/** The server's tracker measures real latency; the static demo passes a fake one. */
export class Tracker extends BaseTracker {
  constructor() {
    super(latency)
  }
}

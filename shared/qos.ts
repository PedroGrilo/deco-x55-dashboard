import type { BandwidthUpdate, PriorityUpdate, QosMode } from "./types.ts"

// Shared by the server and the static demo build: no Node imports here.

type Body = Record<string, unknown>

/** The Deco app's mode lists: newer QoS (component version 2, HomeShield) and the older one. */
export const QOS_MODES_V2: QosMode[] = ["fair", "game", "streaming_media", "social", "online_conference", "custom"]
export const QOS_MODES_V1: QosMode[] = ["fair", "game", "media", "surf", "chat", "custom"]
const ALL_MODES = new Set<string>([...QOS_MODES_V2, ...QOS_MODES_V1])

/** Priority lengths the app offers, in hours; -1 = always. */
export const PRIORITY_HOURS = [1, 2, 4, -1] as const

/** The app accepts 1 Mbps up to the router's maximum (10 Gbps when it gives none). */
export const BANDWIDTH_MIN = 1
export const BANDWIDTH_MAX = 10_000

export function parseQosMode(b: Body): QosMode | null {
  // "custom" needs per-category levels the dashboard does not edit, so it cannot be picked here.
  return typeof b.mode === "string" && ALL_MODES.has(b.mode) && b.mode !== "custom" ? (b.mode as QosMode) : null
}

const mbps = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= BANDWIDTH_MIN && v <= BANDWIDTH_MAX ? v : null)

export function parseBandwidthUpdate(b: Body): BandwidthUpdate | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  const up = mbps(b.up)
  const down = mbps(b.down)
  return up === null || down === null ? null : { enable: true, up, down }
}

export function parsePriorityUpdate(b: Body): PriorityUpdate | null {
  const d = b.duration
  if (d === 0 || d === -1) return { duration: d }
  return typeof d === "number" && PRIORITY_HOURS.some((h) => h > 0 && h * 3600 === d) ? { duration: d } : null
}

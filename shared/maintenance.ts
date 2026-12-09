import type { AutoUpdateUpdate, RebootScheduleUpdate } from "./types.ts"

// Shared by the server and the static demo build: no Node imports here.

type Body = Record<string, unknown>

const MINUTES_PER_DAY = 24 * 60

/** The Deco app offers two-hour update windows starting on any hour. */
export const AUTO_UPDATE_WINDOW = 120

/** The app's default when the router has none: 03:00–05:00. */
export const AUTO_UPDATE_DEFAULT_START = 180

const intIn = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null)

export function parseRebootScheduleUpdate(b: Body): RebootScheduleUpdate | null {
  if (typeof b.enable !== "boolean" || (b.repeat !== "daily" && b.repeat !== "weekly")) return null
  const day = intIn(b.day, 0, 6)
  const time = intIn(b.time, 0, MINUTES_PER_DAY - 1)
  return day === null || time === null ? null : { enable: b.enable, repeat: b.repeat, day, time }
}

export function parseAutoUpdateUpdate(b: Body): AutoUpdateUpdate | null {
  if (typeof b.enable !== "boolean") return null
  const start = intIn(b.start, 0, MINUTES_PER_DAY - 1)
  return start === null || start % 60 !== 0 ? null : { enable: b.enable, start }
}

export const autoUpdateEnd = (start: number) => (start + AUTO_UPDATE_WINDOW) % MINUTES_PER_DAY

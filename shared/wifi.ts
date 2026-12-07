import type { LedMode, LedUpdate, WifiScheduleUpdate } from "./types.ts"

// No Node imports: used by the server, the static demo and the dashboard's forms.

export const MINUTES_PER_DAY = 24 * 60

const minute = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < MINUTES_PER_DAY ? v : null)

/** 0..1439 -> "HH:MM" */
export function minutesToTime(m: number): string {
  const v = ((Math.round(m) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`
}

/** "HH:MM" -> 0..1439, or null */
export function timeToMinutes(s: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** The window ends the next day (the Deco app labels the end time "(next day)"). */
export const crossesMidnight = (start: number, end: number) => start >= end

/** Length of a daily window in minutes (start == end is read as a whole day). */
export const windowLength = (start: number, end: number) => (end > start ? end - start : MINUTES_PER_DAY - start + end)

type Body = Record<string, unknown>

/** Both times are required when the window is on, and they cannot be equal (the router's meaning of that is unknown). */
function window(b: Body): { start: number; end: number } | null {
  const start = minute(b.start)
  const end = minute(b.end)
  return start === null || end === null || start === end ? null : { start, end }
}

export function parseWifiScheduleUpdate(b: Body): WifiScheduleUpdate | null {
  if (typeof b.enable !== "boolean") return null
  if (!b.enable) return { enable: false }
  const w = window(b)
  if (!w) return null
  if (b.keep24 !== undefined && typeof b.keep24 !== "boolean") return null
  return { enable: true, ...w, keep24: b.keep24 === true }
}

const LED_MODES: LedMode[] = ["on", "off", "night"]

export function parseLedUpdate(b: Body): LedUpdate | null {
  const mode = b.mode as LedMode
  if (!LED_MODES.includes(mode)) return null
  if (mode !== "night") return { mode }
  const w = window(b)
  return w ? { mode, ...w } : null
}

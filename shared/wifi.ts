import type { ChannelUpdate, GuestUpdate, LedMode, LedUpdate, RadioBand, SecurityMode, SecurityUpdate, WifiScheduleUpdate } from "./types.ts"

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

export function parseEnable(b: Body): boolean | null {
  return typeof b.enable === "boolean" ? b.enable : null
}

export const RADIO_BANDS: RadioBand[] = ["band2_4", "band5", "band5_2", "band6", "band6_2"]
const WIDTHS = [20, 40, 80, 160, 240, 320]

/** Shape only: whether the router offers that width and channel is checked against what it reports. */
export function parseChannelUpdate(b: Body): ChannelUpdate | null {
  const band = b.band as RadioBand
  if (!RADIO_BANDS.includes(band)) return null
  const width = b.width === null ? null : WIDTHS.includes(b.width as number) ? (b.width as number) : undefined
  if (width === undefined || (width === null && band !== "band2_4")) return null
  const channel = b.channel === undefined || b.channel === null ? null : typeof b.channel === "number" && Number.isInteger(b.channel) && b.channel > 0 && b.channel < 256 ? b.channel : undefined
  if (channel === undefined) return null
  return { band, width, channel }
}

export const SECURITY_MODES: SecurityMode[] = ["wpa3+wpa2", "wpa3", "wpa2", "wpa2+wpa", "owe", "none"]
/** Modes without a password. */
export const isOpenMode = (m: string) => m === "none" || m === "owe"
/** WPA2/WPA3 passphrase: 8–63 printable ASCII characters. */
export const WPA_PASSPHRASE = /^[\x20-\x7e]{8,63}$/

export function parseSecurityUpdate(b: Body): SecurityUpdate | null {
  if (b.network !== "host" && b.network !== "guest") return null
  const mode = b.mode as SecurityMode
  if (!SECURITY_MODES.includes(mode)) return null
  const u: SecurityUpdate = { network: b.network, mode }
  if (b.password !== undefined) {
    if (typeof b.password !== "string" || !WPA_PASSPHRASE.test(b.password) || isOpenMode(mode)) return null
    u.password = b.password
  }
  return u
}

/** Guest network lifetimes the Deco app offers (seconds); -1 = always, 0 = off when idle. */
export const GUEST_DURATIONS = [3600, 14400, 86400, -1, 0]

export function parseGuestUpdate(b: Body): GuestUpdate | null {
  const u: GuestUpdate = {}
  for (const k of ["localAccess", "seeEachOther"] as const) {
    if (b[k] === undefined) continue
    if (typeof b[k] !== "boolean") return null
    u[k] = b[k]
  }
  if (b.duration !== undefined) {
    if (!GUEST_DURATIONS.includes(b.duration as number)) return null
    u.duration = b.duration as number
  }
  return Object.keys(u).length ? u : null
}

const LED_MODES: LedMode[] = ["on", "off", "night"]

export function parseLedUpdate(b: Body): LedUpdate | null {
  const mode = b.mode as LedMode
  if (!LED_MODES.includes(mode)) return null
  if (mode !== "night") return { mode }
  const w = window(b)
  return w ? { mode, ...w } : null
}

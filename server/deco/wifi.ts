/**
 * Advanced Wi-Fi settings over the router's local app channel (TMP). Shapes follow the Deco app's
 * beans (decompiled app 3.10.795): field names as Gson writes them, null fields left out, and each
 * request built the way the app's own screens build it. Not yet exercised on real hardware.
 */
import type { LedSettings, LedUpdate, WifiAdvancedSettings, WifiScheduleSettings, WifiScheduleUpdate } from "../../shared/types.ts"
import { MINUTES_PER_DAY } from "../../shared/wifi.ts"

type Raw = Record<string, any>

/** What each read returned (null when the router refused it: not offered by this model or firmware). */
export interface RawWifiAdvanced {
  schedule: Raw | null
  led: Raw | null
}

export const EMPTY_WIFI_ADVANCED: Omit<WifiAdvancedSettings, "status" | "account"> = { schedule: null, led: null }

const minuteOr = (v: unknown, fallback: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < MINUTES_PER_DAY ? v : fallback)

/** The app's defaults for a schedule that was never set: off from 00:00 to 07:00. */
const SCHEDULE_START = 0
const SCHEDULE_END = 7 * 60
/** Night mode default when the router has no window yet: 22:00 to 07:00. */
const NIGHT_START = 22 * 60
const NIGHT_END = 7 * 60

function mapSchedule(r: Raw | null): WifiScheduleSettings | null {
  if (!r || typeof r !== "object" || typeof r.enable !== "boolean") return null
  return {
    enable: r.enable,
    start: minuteOr(r.time_begin, SCHEDULE_START),
    end: minuteOr(r.time_end, SCHEDULE_END),
    keep24: r.enable_band2_4 === true,
  }
}

/** led v4 firmwares report per-Deco control; older ones only the network-wide switch. */
export const ledIsV4 = (r: Raw) => "led_individual_control" in r || Array.isArray(r.schedule)

function mapLed(r: Raw | null): LedSettings | null {
  if (!r || typeof r !== "object" || typeof r.enable !== "boolean") return null
  return {
    mode: !r.enable ? "off" : r.enable_night_mode === true ? "night" : "on",
    start: minuteOr(r.time_begin, NIGHT_START),
    end: minuteOr(r.time_end, NIGHT_END),
    individual: r.led_individual_control === true,
  }
}

export function mapWifiAdvanced(raw: RawWifiAdvanced): Omit<WifiAdvancedSettings, "status" | "account"> {
  return { schedule: mapSchedule(raw.schedule), led: mapLed(raw.led) }
}

// ---- Requests --------------------------------------------------------------------

/**
 * WIFI_SCHEDULE_SETTINGS_SET params: the app sends a fresh bean, all four values when on and only
 * the switch when off (the router keeps the last window).
 */
export function wifiScheduleParams(u: WifiScheduleUpdate): Raw {
  if (!u.enable) return { enable: false, has_set_wifi_schedule: true }
  return { enable: true, enable_band2_4: Boolean(u.keep24), has_set_wifi_schedule: true, time_begin: u.start, time_end: u.end }
}

/**
 * AUTO_LED_SET requests, in the order to send them.
 *
 * led v4: one request that sets every Deco alike ("Set all" in the app).
 * Older firmware: the app never mixes `enable` with the night-mode fields in one request; it sends
 * the switch first and the night-mode window second. `enable: true` alone leaves the stored night
 * mode as it was, so the window is sent whenever the wanted state differs from the one read.
 */
export function ledParams(cur: Raw, u: LedUpdate): Raw[] {
  const night = u.mode === "night"
  if (ledIsV4(cur)) {
    if (u.mode === "off") return [{ led_individual_control: false, enable: false }]
    if (!night) return [{ led_individual_control: false, enable: true, enable_night_mode: false }]
    return [{ led_individual_control: false, enable: true, enable_night_mode: true, time_begin: u.start, time_end: u.end }]
  }
  if (u.mode === "off") return cur.enable === false ? [] : [{ enable: false }]
  const out: Raw[] = []
  if (cur.enable !== true) out.push({ enable: true })
  const start = night ? u.start : cur.time_begin
  const end = night ? u.end : cur.time_end
  const differs = (cur.enable_night_mode === true) !== night || (night && (cur.time_begin !== start || cur.time_end !== end))
  if (differs) {
    const second: Raw = { enable_night_mode: night }
    // Switching night mode off sends back the window as read, like the app.
    if (typeof start === "number") second.time_begin = start
    if (typeof end === "number") second.time_end = end
    out.push(second)
  }
  return out
}

/**
 * Reboot schedule and automatic firmware updates over the router's local app channel (TMP).
 * Shapes follow the Deco app's beans (decompiled app 3.10.795): RebootScheduleBean
 * {enable, setting: {mode, day, time}} for REBOOT_SCHEDULE_GET/SET and AutoUpdateBean
 * {enable_auto_update, time_begin, time_end} for FW_AUTO_UPDATE_GET/SET. Times are minutes since
 * midnight on the router's clock; day is 0 = Monday … 6 = Sunday (the app computes it as
 * (Calendar.DAY_OF_WEEK + 5) % 7). Not yet exercised on real hardware.
 */
import type { AutoUpdateSettings, AutoUpdateUpdate, RebootRepeat, RebootSchedule, RebootScheduleUpdate } from "../../shared/types.ts"
import { AUTO_UPDATE_DEFAULT_START, autoUpdateEnd } from "../../shared/maintenance.ts"

type Raw = Record<string, any>

const MINUTES_PER_DAY = 24 * 60
const minute = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < MINUTES_PER_DAY ? v : null)

const REPEAT: Record<string, RebootRepeat> = { every_day: "daily", every_week: "weekly", every_month: "monthly" }
const MODE: Record<RebootScheduleUpdate["repeat"], string> = { daily: "every_day", weekly: "every_week" }

/** REBOOT_SCHEDULE_GET. A Deco that never had one set answers with enable false and no setting. */
export function mapRebootSchedule(r: Raw | null): RebootSchedule | null {
  if (!r || typeof r.enable !== "boolean") return null
  const s: Raw = r.setting ?? {}
  // The app reads anything it does not know as weekly.
  const repeat = REPEAT[String(s.mode)] ?? "weekly"
  const day = typeof s.day === "number" && Number.isInteger(s.day) && s.day >= 0 ? s.day : 0
  return { enable: r.enable, repeat, day: repeat === "weekly" ? day % 7 : day, time: minute(s.time) ?? 0 }
}

/** REBOOT_SCHEDULE_SET: the app sends a fresh bean, with the day even when the repeat is daily. */
export function rebootScheduleParams(u: RebootScheduleUpdate): Raw {
  return { enable: u.enable, setting: { mode: MODE[u.repeat], day: u.day, time: u.time } }
}

/** FW_AUTO_UPDATE_GET. Missing times fall back to the app's default window, 03:00–05:00. */
export function mapAutoUpdate(r: Raw | null): AutoUpdateSettings | null {
  if (!r || typeof r.enable_auto_update !== "boolean") return null
  const start = minute(r.time_begin) ?? AUTO_UPDATE_DEFAULT_START
  return { enable: r.enable_auto_update, start, end: minute(r.time_end) ?? autoUpdateEnd(start) }
}

/** FW_AUTO_UPDATE_SET: a fresh AutoUpdateBean, the window two hours long like the app's picker. */
export function autoUpdateParams(u: AutoUpdateUpdate): Raw {
  return { enable_auto_update: u.enable, time_begin: u.start, time_end: autoUpdateEnd(u.start) }
}

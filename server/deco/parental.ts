/**
 * Parental controls over the router's local app channel (TMP): the HomeShield ("avira family
 * care") profiles of the Deco app, class component/parentalcontrol/avira/athome in app 3.10.795.
 *
 * Verified on an X55 (fw 1.7.5) with a throwaway profile: OWNER_LIST_GET, OWNER_ADD
 * {name (base64), client_list}, OWNER_MODIFY with only owner_id and the fields that change
 * (internet_blocked, name, website_list, time_limits, bed_time, client_list) and OWNER_LIST_REMOVE
 * {owner_list: [id]}. Times are minutes. The X55 keeps time_limits.enable false whatever is sent;
 * the per-day switches enable_workday / enable_weekend are what it stores.
 */
import type { ParentalBedtime, ParentalInput, ParentalProfile, ParentalState } from "../../shared/types.ts"
import { DAY_MINUTES, WEBSITES_MAX } from "../../shared/parental.ts"
import { b64, toB64 } from "./b64.ts"

type Raw = Record<string, any>

const int = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : d)
const normMac = (m: unknown) => String(m ?? "").toUpperCase().replace(/:/g, "-")
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

const clock = (c: Raw | undefined): ParentalBedtime | null => {
  if (!c) return null
  const start = int(c.time_begin, -1)
  const end = int(c.time_end, -1)
  return start >= 0 && end >= 0 && start < DAY_MINUTES && end < DAY_MINUTES && start !== end ? { start, end } : null
}

/** Bedtime as one daily window. The app can also set workday/weekend or per-day windows; the first one that is on is shown. */
function mapBedtime(b: Raw | undefined): ParentalBedtime | null {
  if (!b || b.enable !== true) return null
  if (b.mode === "workday") return (b.workday?.enable !== false && clock(b.workday)) || (b.weekend?.enable !== false && clock(b.weekend)) || null
  if (b.mode === "custom") return (Array.isArray(b.custom) ? (b.custom as Raw[]) : []).map((c) => (c?.enable ? clock(c) : null)).find(Boolean) ?? null
  return clock(b.daily)
}

function mapLimits(t: Raw | undefined): ParentalProfile["limits"] {
  if (!t) return { workday: null, weekend: null }
  // Older firmwares may only use the master switch with a single daily time.
  if (t.mode === "daily" && t.enable === true && int(t.daily_time) > 0) return { workday: int(t.daily_time), weekend: int(t.daily_time) }
  return {
    workday: t.enable_workday === true && int(t.workday_time) > 0 ? int(t.workday_time) : null,
    weekend: t.enable_weekend === true && int(t.weekend_time) > 0 ? int(t.weekend_time) : null,
  }
}

export function mapProfile(o: Raw): ParentalProfile {
  const allowed = int(o.today_allow_max_time, DAY_MINUTES)
  return {
    id: String(o.owner_id ?? ""),
    name: b64(o.name),
    clients: strings(o.client_list).map(normMac),
    paused: o.internet_blocked === true,
    todayOnline: int(o.today_online_time),
    todayAllowed: allowed > 0 && allowed < DAY_MINUTES ? allowed : null,
    limits: mapLimits(o.time_limits),
    bedtime: mapBedtime(o.bed_time),
    websites: strings(o.website_list),
  }
}

export function mapParental(r: Raw, account: string): ParentalState {
  const list = Array.isArray(r.owner_list) ? (r.owner_list as Raw[]) : []
  return {
    status: "ready",
    account,
    profiles: list.map(mapProfile).filter((p) => p.id),
    maxProfiles: int(r.owner_max_count, 16) || 16,
    maxClients: int(r.client_owner_max_count, 32) || 32,
    maxWebsites: Math.min(WEBSITES_MAX, int(r.black_list_max_count, WEBSITES_MAX) || WEBSITES_MAX),
  }
}

/** OWNER_ADD: what the app sends for a new profile (the rest is set right after with OWNER_MODIFY). */
export const addParams = (u: ParentalInput) => ({ name: toB64(u.name), client_list: u.clients })

/** OWNER_MODIFY with every field the dashboard edits. */
export function modifyParams(id: string, u: ParentalInput): Raw {
  const { workday, weekend } = u.limits
  return {
    owner_id: id,
    name: toB64(u.name),
    client_list: u.clients,
    website_list: u.websites,
    time_limits: {
      enable: workday !== null || weekend !== null,
      mode: "workday",
      enable_workday: workday !== null,
      workday_time: workday ?? 0,
      enable_weekend: weekend !== null,
      weekend_time: weekend ?? 0,
    },
    bed_time: u.bedtime
      ? { enable: true, mode: "daily", daily: { enable: true, time_begin: u.bedtime.start, time_end: u.bedtime.end } }
      : { enable: false },
  }
}

export const pauseParams = (id: string, paused: boolean) => ({ owner_id: id, internet_blocked: paused })

export const removeParams = (id: string) => ({ owner_list: [id] })

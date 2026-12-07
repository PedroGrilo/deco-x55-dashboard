/**
 * Advanced Wi-Fi settings over the router's local app channel (TMP). Shapes follow the Deco app's
 * beans (decompiled app 3.10.795): field names as Gson writes them, null fields left out, and each
 * request built the way the app's own screens build it. Not yet exercised on real hardware.
 */
import type {
  ChannelBand,
  ChannelSettings,
  ChannelUpdate,
  GuestOptions,
  GuestUpdate,
  LedSettings,
  LedUpdate,
  RadioBand,
  SecurityMode,
  SecurityUpdate,
  WifiAdvancedSettings,
  WifiScheduleSettings,
  WifiScheduleUpdate,
  WifiSecurity,
  WifiUpdate,
} from "../../shared/types.ts"
import { MINUTES_PER_DAY, RADIO_BANDS, isOpenMode } from "../../shared/wifi.ts"
import { toB64 } from "./b64.ts"
import { DecoError } from "./common.ts"

type Raw = Record<string, any>

/** What each read returned (null when the router refused it: not offered by this model or firmware). */
export interface RawWifiAdvanced {
  schedule: Raw | null
  led: Raw | null
  roaming: Raw | null
  beamforming: Raw | null
  channels: Raw | null
  wireless: Raw | null
}

export const EMPTY_WIFI_ADVANCED: Omit<WifiAdvancedSettings, "status" | "account"> = {
  schedule: null,
  led: null,
  fastRoaming: null,
  beamforming: null,
  channels: null,
  security: { host: null, guest: null },
  guest: null,
}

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

const toggle = (r: Raw | null) => (r && typeof r.enable === "boolean" ? { enable: r.enable } : null)

// ---- Channel and channel width (BANDWIDTH_SWITCH_INFO, component bandwidth_switch) ----

/** Newer firmware (v2) answers per band; older (v1) answers one flat object for 5 GHz, width only. */
export const channelsArePerBand = (r: Raw) => RADIO_BANDS.some((b) => r[b] && typeof r[b] === "object")

const ints = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0) : [])

function mapChannelBand(band: RadioBand, r: Raw, perBand: boolean): ChannelBand | null {
  const options = (Array.isArray(r.support_bandwidth) ? (r.support_bandwidth as Raw[]) : [])
    .filter((o) => typeof o?.bandwidth === "number")
    .map((o) => ({ width: o.bandwidth as number, channels: ints(o.support_channel) }))
    .sort((a, b) => b.width - a.width)
  if (!options.length) return null
  const autoWidth = r.auto_bandwidth === true
  const channel = typeof r.channel === "number" && r.channel > 0 ? r.channel : null
  return {
    band,
    width: autoWidth ? null : typeof r.bandwidth === "number" ? r.bandwidth : null,
    channel,
    autoChannel: perBand ? r.auto_channel !== false : true,
    // The app offers an automatic width only on 2.4 GHz.
    canAutoWidth: perBand && band === "band2_4",
    canPickChannel: perBand,
    options,
  }
}

function mapChannels(r: Raw | null): ChannelSettings | null {
  if (!r || typeof r !== "object") return null
  const perBand = channelsArePerBand(r)
  const bands = perBand
    ? RADIO_BANDS.map((b) => (r[b] && typeof r[b] === "object" ? mapChannelBand(b, r[b], true) : null)).filter((b): b is ChannelBand => !!b)
    : [mapChannelBand("band5", r, false)].filter((b): b is ChannelBand => !!b)
  return bands.length ? { bands } : null
}

/**
 * BANDWIDTH_SWITCH_INFO_SET params: a fresh bean with only the edited band (v2), built from the
 * fields read like the app's channel screen; v1 takes only the 5 GHz width. Refuses a width or
 * channel the router did not offer.
 */
export function channelParams(cur: Raw, u: ChannelUpdate): Raw {
  const perBand = channelsArePerBand(cur)
  const raw: Raw | undefined = perBand ? cur[u.band] : u.band === "band5" ? cur : undefined
  const band = raw ? mapChannelBand(u.band, raw, perBand) : null
  if (!band) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
  if (u.width === null ? !band.canAutoWidth : !band.options.some((o) => o.width === u.width)) {
    throw new DecoError("channel_unsupported", "The Deco does not offer that channel width", 400)
  }
  if (u.channel != null) {
    const allowed = u.width === null ? band.options.flatMap((o) => o.channels) : band.options.find((o) => o.width === u.width)!.channels
    if (!band.canPickChannel || !allowed.includes(u.channel)) throw new DecoError("channel_unsupported", "The Deco does not offer that channel at this width", 400)
  }
  if (!perBand) return { bandwidth: u.width }
  const p: Raw = {}
  if (u.width === null) p.auto_bandwidth = true
  else {
    p.bandwidth = u.width
    if (typeof raw!.auto_bandwidth === "boolean") p.auto_bandwidth = false
  }
  if (u.channel == null) p.auto_channel = true
  else Object.assign(p, { channel: u.channel, auto_channel: false })
  if (typeof raw!.usb_channel_backoff_status === "string") p.usb_channel_backoff_status = raw!.usb_channel_backoff_status
  return { [u.band]: p }
}

// ---- Security mode and guest options (WIRELESS_GET/SET, the app's Wi-Fi bean) ----

/** Bands the app writes the main and guest networks to (60 GHz always mirrors 5 GHz); 6 GHz is set apart. */
const MAIN_BANDS = ["band2_4", "band5_1", "band5_2", "band60"]
const SIX_BANDS = ["band6", "band6_2"]

const presentBands = (w: Raw, list: string[]) => list.filter((b) => w[b] && typeof w[b] === "object")

/**
 * Modes offered, the way the app works them out: the full list when the router reports an
 * encryption mode, WPA3 when it reports the WPA3 switch, Enhanced Open when 2.4 GHz says it can,
 * and no open network when the router asks for strong passwords.
 */
function offeredModes(w: Raw, net: Raw): SecurityMode[] {
  if (typeof net.encryption_mode !== "string") return []
  const modes: SecurityMode[] = []
  if ("enable_wpa3" in net) modes.push("wpa3+wpa2", "wpa3")
  modes.push("wpa2", "wpa2+wpa")
  if (w.band2_4?.owe_support === true) modes.push("owe")
  if (w.config_spec?.password_strength !== "STRONG") modes.push("none")
  return modes
}

function mapSecurity(w: Raw | null, network: "host" | "guest"): WifiSecurity | null {
  const net = w?.band2_4?.[network]
  if (!net || typeof net !== "object") return null
  const modes = offeredModes(w!, net)
  return modes.length ? { mode: net.encryption_mode, modes } : null
}

function mapGuest(w: Raw | null): GuestOptions | null {
  const g = w?.band2_4?.guest
  if (!g || typeof g !== "object") return null
  const o: GuestOptions = {
    // Both flags are the inverse of what the app's switches say.
    localAccess: typeof g.host_isolation === "boolean" ? !g.host_isolation : null,
    seeEachOther: typeof g.client_isolation === "boolean" ? !g.client_isolation : null,
    duration: typeof g.access_duration === "number" ? g.access_duration : null,
    remaining: typeof g.remain_time === "number" && g.remain_time >= 0 ? g.remain_time : null,
  }
  return o.localAccess === null && o.seeEachOther === null && o.duration === null ? null : o
}

/**
 * WIRELESS_SET params for a new security mode, like the app's main and guest screens: per band a
 * fresh network bean with the name, password and on/off state as read plus the new mode. Open
 * modes send an empty password; the old WPA3 switch goes along when the router reports it.
 */
export function securityParams(w: Raw, u: SecurityUpdate): Raw {
  const first = w.band2_4?.[u.network]
  const modes = first ? offeredModes(w, first) : []
  if (!modes.includes(u.mode)) throw new DecoError("security_unsupported", "This Deco does not offer that security mode", 400)
  const open = isOpenMode(u.mode)
  if (!open && !u.password && !first.password) throw new DecoError("wifi_password_required", "Enter a password for this network", 400)
  const out: Raw = {}
  for (const b of presentBands(w, MAIN_BANDS)) {
    const cur: Raw | undefined = w[b][u.network]
    if (!cur) continue
    const n: Raw = { enable: cur.enable, ssid: cur.ssid, password: open ? "" : u.password ? toB64(u.password) : cur.password, encryption_mode: u.mode }
    if (u.network === "host" && typeof cur.enable_hide_ssid === "boolean") n.enable_hide_ssid = cur.enable_hide_ssid
    // The app sets the legacy flag for every SAE-based mode, OWE included.
    if ("enable_wpa3" in cur) n.enable_wpa3 = u.mode === "wpa3" || u.mode === "wpa3+wpa2" || u.mode === "owe"
    out[b] = { [u.network]: n }
  }
  return out
}

/**
 * WIRELESS_SET params for the guest options, as deltas like the app: "local access" sends both
 * isolation flags (as the app does), "see each other" only its own; the lifetime skips 6 GHz.
 */
export function guestParams(w: Raw, u: GuestUpdate): Raw {
  const g = mapGuest(w)
  if (!g) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
  const out: Raw = {}
  const put = (bands: string[], patch: Raw) => {
    for (const b of presentBands(w, bands)) {
      if (!w[b].guest) continue
      out[b] = { guest: { ...(out[b]?.guest ?? {}), ...patch } }
    }
  }
  if (u.localAccess !== undefined) {
    if (g.localAccess === null) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
    put([...MAIN_BANDS, ...SIX_BANDS], { host_isolation: !u.localAccess, client_isolation: !u.localAccess })
  }
  if (u.seeEachOther !== undefined) {
    if (g.seeEachOther === null) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
    put([...MAIN_BANDS, ...SIX_BANDS], { client_isolation: !u.seeEachOther })
  }
  if (u.duration !== undefined) {
    if (g.duration === null) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
    put(MAIN_BANDS, { access_duration: u.duration })
  }
  return out
}

/**
 * Guest network on/off, name or password, as the Deco app writes them (WIRELESS_SET).
 * - on/off only: a delta `{guest:{enable}}` per band, like the app's toggle;
 * - name or password: a fresh guest bean per band that keeps the band's own on/off and security mode;
 * - a guest network never set up in the app is turned on like the app's first-time screen
 *   (current name and password, and "always on" where the Deco limits how long guests stay).
 * 6 GHz guest follows the switch only where the 6 GHz main network is on.
 */
export function guestWifiParams(w: Raw, u: { enable?: boolean; ssid?: string; password?: string }): Raw {
  const bands = presentBands(w, MAIN_BANDS).filter((b) => w[b].guest && typeof w[b].guest === "object")
  if (!bands.length) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
  const edit = u.ssid !== undefined || u.password !== undefined
  const fresh = u.enable === true && w[bands[0]].guest.has_set_guest_network === false
  const out: Raw = {}
  for (const b of bands) {
    const cur: Raw = w[b].guest
    if (!edit && !fresh) {
      out[b] = { guest: { enable: u.enable } }
      continue
    }
    const n: Raw = {
      ssid: u.ssid !== undefined ? toB64(u.ssid) : cur.ssid,
      password: u.password !== undefined ? toB64(u.password) : cur.password,
      enable: u.enable ?? cur.enable,
    }
    for (const k of ["enable_wpa3", "encryption_mode", "vlan_id"]) if (k in cur) n[k] = cur[k]
    if (fresh && "access_duration" in cur) n.access_duration = -1
    out[b] = { guest: n }
  }
  if (u.enable !== undefined) {
    for (const b of presentBands(w, SIX_BANDS)) {
      if (w[b].guest && typeof w[b].guest === "object") out[b] = { guest: { enable: u.enable && w[b].host?.enable === true } }
    }
  }
  return out
}

const isObj = (v: unknown): v is Raw => !!v && typeof v === "object"

/**
 * Main network: per band a fresh host bean like the app's Wi-Fi screen sends
 * (`{enable, ssid, password, enable_hide_ssid, enable_wpa3?, encryption_mode?}`), with that band's
 * own on/off. A name, password or hidden change goes to every 2.4/5 GHz band; on/off only to the
 * bands asked for. 6 GHz is touched only when it is asked for by name.
 */
function hostWifiParams(w: Raw, u: WifiUpdate): Raw {
  const asked = u.bands ? new Set<string>(u.bands) : null
  const edit = u.ssid !== undefined || u.password !== undefined || u.hidden !== undefined
  const out: Raw = {}
  for (const b of presentBands(w, [...MAIN_BANDS, ...SIX_BANDS])) {
    const cur = w[b].host
    if (!isObj(cur)) continue
    const toggled = u.enable !== undefined && (asked ? asked.has(b) : MAIN_BANDS.includes(b))
    if (!toggled && !(edit && MAIN_BANDS.includes(b))) continue
    const n: Raw = {
      enable: toggled ? u.enable : cur.enable,
      ssid: u.ssid !== undefined ? toB64(u.ssid) : cur.ssid,
      password: u.password !== undefined ? toB64(u.password) : cur.password,
      enable_hide_ssid: u.hidden ?? cur.enable_hide_ssid ?? false,
    }
    for (const k of ["enable_wpa3", "encryption_mode"]) if (k in cur) n[k] = cur[k]
    out[b] = { host: n }
  }
  if (!Object.keys(out).length) throw new DecoError("not_supported", "This Deco does not offer that setting right now", 409)
  return out
}

/**
 * IoT network, as the app's IoT screen saves it: a full bean on 2.4 GHz and 5 GHz (and band60,
 * which mirrors 5 GHz), each with its own on/off. Turning the network off turns every band off.
 */
function iotWifiParams(w: Raw, u: WifiUpdate): Raw {
  const bands = presentBands(w, ["band2_4", "band5_1", "band5_2", "band60"]).filter((b) => isObj(w[b].iot))
  const base = w.band2_4?.iot
  if (!isObj(base)) throw new DecoError("no_iot", "This Deco has no IoT network", 400)
  const on = u.enable ?? base.enable === true
  const out: Raw = {}
  for (const b of bands) {
    const cur: Raw = w[b].iot
    const five = b !== "band2_4"
    // band5_2 is left alone unless the network is being turned off, like the app does.
    if (b === "band5_2" && on) continue
    const enable = !on ? false : five ? (u.enable5g ?? cur.enable === true) : true
    const n: Raw = {
      enable,
      ssid: u.ssid !== undefined ? toB64(u.ssid) : (base.ssid ?? cur.ssid),
      password: u.password !== undefined ? toB64(u.password) : (base.password ?? cur.password),
    }
    for (const k of ["enable_wpa3", "encryption_mode", "need_set_vlan", "vlan_id"]) if (k in cur) n[k] = cur[k]
    out[b] = { iot: n }
  }
  return out
}

/** Every Wi-Fi change the Wi-Fi page makes, as a WIRELESS_SET body. */
export function wifiParams(w: Raw, u: WifiUpdate): Raw {
  if (u.network === "iot") return iotWifiParams(w, u)
  if (u.network === "guest") return guestWifiParams(w, u)
  return hostWifiParams(w, u)
}

export function mapWifiAdvanced(raw: RawWifiAdvanced): Omit<WifiAdvancedSettings, "status" | "account"> {
  return {
    schedule: mapSchedule(raw.schedule),
    led: mapLed(raw.led),
    fastRoaming: toggle(raw.roaming),
    beamforming: toggle(raw.beamforming),
    channels: mapChannels(raw.channels),
    security: { host: mapSecurity(raw.wireless, "host"), guest: mapSecurity(raw.wireless, "guest") },
    guest: mapGuest(raw.wireless),
  }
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

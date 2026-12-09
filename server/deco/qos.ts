/**
 * Speed test and QoS over the router's local app channel (TMP). Shapes follow the Deco app's
 * beans (decompiled app 3.10.795): SpeedTestBean, SpeedTestServerParams, QosBean, BandWidthBean
 * and the ClientBean the QoS screens send. Not yet exercised on real hardware.
 */
import type { BandwidthUpdate, QosBandwidth, QosMode, QosSettings, SpeedTestResult } from "../../shared/types.ts"
import { BANDWIDTH_MAX, QOS_MODES_V1, QOS_MODES_V2 } from "../../shared/qos.ts"

type Raw = Record<string, any>

const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)

/** The router counts in kbps of 1024 bits, like the app (Mbps × 1024). */
export const KBPS_PER_MBPS = 1024
const toMbps = (kbps: unknown) => Math.round(((finite(kbps) ?? 0) / KBPS_PER_MBPS) * 10) / 10

// ---- Speed test (SPEEDTEST_INFO_GET / SPEEDTEST_START) ----

/** SPEEDTEST_INFO_GET status: down_test | up_test | idle. */
export function speedTestPhase(r: Raw | null): "down" | "up" | null {
  if (r?.status === "down_test") return "down"
  if (r?.status === "up_test") return "up"
  return null
}

/** The last finished result, or null when the router never ran one. */
export function mapSpeedTest(r: Raw | null): SpeedTestResult | null {
  const at = finite(r?.last_speed_test_time)
  if (!r || !at || at <= 0 || r.ever_tested === false) return null
  const down = toMbps(r.down_speed)
  const up = toMbps(r.up_speed)
  if (down <= 0 && up <= 0) return null
  const ping = finite(r.ping_time)
  const jitter = finite(r.ping_jitter)
  return { at: at * 1000, down, up, ping: ping !== null && ping >= 0 ? ping : null, jitter: jitter !== null && jitter >= 0 ? jitter : null }
}

/** What the app sends when the server is left on automatic (it adds "type" only on multi-server firmwares). */
export const SPEEDTEST_START_PARAMS = { is_auto: true }

/** The app gives up on a test after 90 s. */
export const SPEEDTEST_TIMEOUT_MS = 90_000

// ---- QoS mode (QOS_MODE_GET / QOS_MODE_SET) ----

const V1_ONLY = new Set<string>(["media", "surf", "chat"])

/**
 * The app picks the mode list from the QoS component version, which the dashboard does not
 * negotiate: a Deco already on one of the older modes gets the older list, every other one the
 * newer (HomeShield) list.
 */
export function mapQosMode(r: Raw | null): QosSettings["mode"] {
  if (!r || typeof r.qos_mode !== "string") return null
  return { mode: r.qos_mode, modes: V1_ONLY.has(r.qos_mode) ? QOS_MODES_V1 : QOS_MODES_V2 }
}

/** QOS_MODE_SET: the app's QosBean with only the mode (custom_detail is left out, as Gson drops nulls). */
export const qosModeParams = (mode: QosMode) => ({ qos_mode: mode })

// ---- Internet plan bandwidth (BANDWIDTH_GET / BANDWIDTH_SET) ----

/** The app's ceiling when the router gives none (10 Gbps). */
const DEFAULT_MAX_KBPS = BANDWIDTH_MAX * KBPS_PER_MBPS

export function mapBandwidth(r: Raw | null): QosBandwidth | null {
  if (!r || typeof r.enable !== "boolean") return null
  const max = (v: unknown) => Math.max(1, Math.floor((finite(v) && (v as number) > 0 ? (v as number) : DEFAULT_MAX_KBPS) / KBPS_PER_MBPS))
  return {
    enable: r.enable,
    up: Math.round((finite(r.upstream_bandwidth) ?? 0) / KBPS_PER_MBPS),
    down: Math.round((finite(r.downstream_bandwidth) ?? 0) / KBPS_PER_MBPS),
    upMax: max(r.upstream_bandwidth_max),
    downMax: max(r.downstream_bandwidth_max),
  }
}

/** Fields of BandWidthBean marked @Expose(serialize = false): read-only, never sent back. */
const READ_ONLY = ["downstream_bandwidth_max", "upstream_bandwidth_max", "has_set_bandwidth", "support_service_priority"]

/** BANDWIDTH_SET: the bean as read, with the switch and (when on) the values typed in, as "custom". */
export function bandwidthParams(cur: Raw, u: BandwidthUpdate): Raw {
  const out: Raw = { ...cur }
  for (const k of READ_ONLY) delete out[k]
  out.enable = u.enable
  if (u.enable) {
    out.bandwidth_mode = "custom"
    out.upstream_bandwidth = u.up! * KBPS_PER_MBPS
    out.downstream_bandwidth = u.down! * KBPS_PER_MBPS
  }
  return out
}

// ---- Device priority (CLIENT_LIST_SET) ----

/**
 * CLIENT_LIST_SET params as the app's QoS screens build them: a fresh ClientBean with the MAC and
 * the priority fields (Gson also writes the bean's primitive defaults, which are copied here).
 * duration is in seconds, -1 = always, 0 = off.
 */
export function priorityParams(mac: string, spaceId: string | undefined, duration: number): Raw {
  const client: Raw =
    duration === 0
      ? { mac, space_id: "", enable_priority: false, remain_time: 0, user_set_name_type: false }
      : { mac, space_id: spaceId ?? "", enable_priority: true, remain_time: duration, time_period: duration, user_set_name_type: false }
  return { client_list: [client] }
}

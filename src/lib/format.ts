import {
  Cable,
  Camera,
  Cpu,
  Gamepad2,
  Laptop,
  Lightbulb,
  Monitor,
  Printer,
  Router,
  Server,
  Smartphone,
  Speaker,
  Tablet,
  Tv,
  Watch,
  type LucideIcon,
} from "lucide-react"
import { isKey, type TFn } from "./i18n"

/** bytes per second -> "12.4 Mbps" */
export function formatRate(bytesPerSec: number): string {
  const bits = bytesPerSec * 8
  if (bits < 1000) return `${Math.round(bits)} bps`
  if (bits < 1e6) return `${(bits / 1e3).toFixed(bits < 1e4 ? 1 : 0)} Kbps`
  if (bits < 1e9) return `${(bits / 1e6).toFixed(bits < 1e7 ? 2 : 1)} Mbps`
  return `${(bits / 1e9).toFixed(2)} Gbps`
}

/** compact axis label: 23M, 450K */
export function formatRateShort(bytesPerSec: number): string {
  const bits = bytesPerSec * 8
  if (bits >= 1e9) return `${+(bits / 1e9).toFixed(1)}G`
  if (bits >= 1e6) return `${+(bits / 1e6).toFixed(bits < 1e7 ? 1 : 0)}M`
  if (bits >= 1e3) return `${Math.round(bits / 1e3)}K`
  return `${Math.round(bits)}`
}

/** bytes -> "1.24 GB" */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const v = bytes / 1024 ** i
  return `${v.toFixed(i === 0 || v >= 100 ? 0 : v >= 10 ? 1 : 2)} ${units[i]}`
}

export function formatPercent(v?: number | null): string {
  if (v === undefined || v === null) return "—"
  return `${Math.round(ratio(v) * 100)}%`
}

export function ratio(v?: number | null): number {
  if (v === undefined || v === null) return 0
  return v > 1 ? v / 100 : v
}

export function formatMs(ms?: number | null): string {
  if (ms === undefined || ms === null) return "—"
  return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`
}

export function formatClock(ts: number, locale: string, seconds = true): string {
  return new Date(ts).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined })
}

/** "há 3 minutos" / "3 minutes ago" */
export function timeAgo(ts: number, locale: string, now = Date.now()): string {
  const s = Math.round((ts - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" })
  const abs = Math.abs(s)
  if (abs < 10) return rtf.format(0, "second")
  if (abs < 60) return rtf.format(s, "second")
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute")
  if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour")
  return rtf.format(Math.round(s / 86400), "day")
}

/** elapsed time -> "2 h 14 min" */
export function formatDuration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000))
  if (m < 1) return "< 1 min"
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ${m % 60} min`
  return `${Math.floor(h / 24)} d ${h % 24} h`
}

const bandNames: Record<string, string> = {
  band2_4: "2.4 GHz",
  band5: "5 GHz",
  band5_1: "5 GHz",
  band5_2: "5 GHz-2",
  band6: "6 GHz",
  band6_2: "6 GHz-2",
}

export function bandLabel(t: TFn, band: string): string {
  if (band === "wired") return t("conn.wired")
  return bandNames[band] ?? (band || "—")
}

export function connectionLabel(t: TFn, c: string, wired?: boolean): string {
  return wired ? t("conn.wired") : bandLabel(t, c)
}

/** Looks up `<prefix>.<value>` in the dictionary, falling back to the raw value. */
function lookup(t: TFn, prefix: string, value: string): string {
  const k = `${prefix}.${value}`
  return isKey(k) ? t(k) : value || "—"
}

export const networkLabel = (t: TFn, n: string) => lookup(t, "net", n)
export const dialTypeLabel = (t: TFn, d: string) => lookup(t, "dial", d)
export const signalLabel = (t: TFn, s: string) => lookup(t, "signal", s)
export const clientTypeLabel = (t: TFn, s: string) => lookup(t, "ctype", s).replace(/_/g, " ")

const clientIcons: Record<string, LucideIcon> = {
  phone: Smartphone,
  pc: Laptop,
  laptop: Laptop,
  tablet: Tablet,
  tv: Tv,
  game_console: Gamepad2,
  server: Server,
  speaker: Speaker,
  printer: Printer,
  camera: Camera,
  watch: Watch,
  iot_device: Lightbulb,
  router: Router,
  desktop: Monitor,
}

export function clientIcon(type: string, wired?: boolean): LucideIcon {
  return clientIcons[type] ?? (wired ? Cable : Cpu)
}

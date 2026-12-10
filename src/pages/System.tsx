import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Clock, Play, TerminalSquare } from "lucide-react"
import { toast } from "sonner"
import { TIMEZONES } from "../../shared/timezones"
import { api, getRefreshMs, useOverview, useSession, useTime } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { errorText, isKey, useI18n, type Lang } from "@/lib/i18n"
import type { TKey } from "@/lib/locales"
import { useTheme } from "@/components/theme"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PageHeader } from "@/components/PageHeader"
import { Spinner } from "@/components/spinner"
import { ModeCard } from "@/components/network/ModeCard"
import { MaintenanceCard } from "@/components/MaintenanceCard"
import { NotificationsCard } from "@/components/NotificationsCard"
import { RebootButton } from "./Devices"

// Read-only forms used by the Deco's own local web UI.
const PRESETS: { label: TKey; path: string; payload: object }[] = [
  { label: "console.p_devices", path: "admin/device?form=device_list", payload: { operation: "read" } },
  { label: "console.p_clients", path: "admin/client?form=client_list", payload: { operation: "read", params: { device_mac: "default" } } },
  { label: "console.p_wan", path: "admin/network?form=wan_ipv4", payload: { operation: "read" } },
  { label: "console.p_internet", path: "admin/network?form=internet", payload: { operation: "read" } },
  { label: "console.p_ipv6", path: "admin/network?form=ipv6", payload: { operation: "read" } },
  { label: "console.p_lan", path: "admin/network?form=lan_ip", payload: { operation: "read" } },
  { label: "console.p_perf", path: "admin/network?form=performance", payload: { operation: "read" } },
  { label: "console.p_wifi", path: "admin/wireless?form=wlan", payload: { operation: "read" } },
  { label: "console.p_power", path: "admin/wireless?form=power", payload: { operation: "read" } },
  { label: "console.p_time", path: "admin/device?form=timesetting", payload: { operation: "read" } },
  { label: "console.p_logtypes", path: "admin/log_export?form=types", payload: { operation: "read" } },
]

function ApiConsole() {
  const { t } = useI18n()
  const [path, setPath] = useState(PRESETS[0].path)
  const [payload, setPayload] = useState(JSON.stringify(PRESETS[0].payload, null, 2))
  const [out, setOut] = useState("")
  const [busy, setBusy] = useState(false)
  const [isError, setIsError] = useState(false)

  let parsed: unknown = null
  let parseError = false
  try {
    parsed = JSON.parse(payload)
  } catch {
    parseError = true
  }
  const isWrite = !parseError && typeof parsed === "object" && parsed !== null && !["read", "load"].includes(String((parsed as { operation?: string }).operation))

  async function send() {
    setBusy(true)
    try {
      const r = await api.raw(path, parsed)
      setOut(JSON.stringify(r.result, null, 2))
      setIsError(false)
    } catch (err) {
      setOut(errorText(t, err))
      setIsError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <TerminalSquare className="size-4 text-muted-foreground" /> {t("console.title")}
        </CardTitle>
        <CardDescription>{t("console.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button
              key={p.path}
              variant={p.path === path ? "secondary" : "ghost"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setPath(p.path)
                setPayload(JSON.stringify(p.payload, null, 2))
              }}
            >
              {t(p.label)}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="path">Endpoint</Label>
              <Input id="path" value={path} onChange={(e) => setPath(e.target.value)} className="font-mono text-xs" spellCheck={false} maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payload">Payload (JSON)</Label>
              <Textarea id="payload" value={payload} onChange={(e) => setPayload(e.target.value)} className="min-h-40 font-mono text-xs" spellCheck={false} />
              {parseError && <p className="text-xs text-critical-ink">{t("console.invalid_json")}</p>}
              {isWrite && <p className="text-xs text-warning-ink">{t("console.write_warning")}</p>}
            </div>
            <Button onClick={send} disabled={busy || parseError || !path}>
              {busy ? <Spinner size="sm" /> : <Play className="size-4" />} {t("action.send")}
            </Button>
          </div>
          <div className="space-y-2">
            <Label>{t("console.response")}</Label>
            <pre className={`h-[300px] overflow-auto rounded-lg border bg-muted/60 p-3 font-mono text-xs leading-relaxed ${isError ? "text-critical-ink" : ""}`}>
              {out || <span className="text-muted-foreground">—</span>}
            </pre>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function Pref({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 border-b py-2 last:border-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

const utcOffset = (m: number) => {
  const sign = m < 0 ? "−" : "+"
  const a = Math.abs(m)
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`
}

/** The router's time zone (used for its log, schedules and the clock it reports). */
function TimeZoneCard() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const { data, isPending, error } = useTime()
  const [continent, setContinent] = useState<string>()
  const [region, setRegion] = useState<string>()
  const [busy, setBusy] = useState(false)
  const cont = continent ?? data?.continent ?? ""
  const reg = region ?? data?.region ?? ""
  const regions = TIMEZONES[cont] ?? []
  const valid = regions.some((z) => z[0] === reg)
  const changed = !!data && valid && (cont !== data.continent || reg !== data.region)
  const continentLabel = (c: string) => {
    const k = `tz.${c}`
    return isKey(k) ? t(k) : c
  }

  async function save() {
    setBusy(true)
    try {
      await api.setTime(cont, reg)
      await qc.invalidateQueries({ queryKey: ["time"] })
      setContinent(undefined)
      setRegion(undefined)
      toast.success(t("time.saved"))
    } catch (err) {
      toast.error(t("time.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Clock className="size-4 text-muted-foreground" /> {t("time.title")}
        </CardTitle>
        <CardDescription>{t("time.hint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="py-4 text-sm text-muted-foreground">{t("common.loading")}</div>
        ) : error ? (
          <div className="py-4 text-sm text-critical-ink">{errorText(t, error)}</div>
        ) : (
          <>
            <Pref title={t("time.continent")}>
              <Select
                value={cont}
                onValueChange={(v) => {
                  setContinent(v)
                  setRegion("")
                }}
              >
                <SelectTrigger className="w-48" aria-label={t("time.continent")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(TIMEZONES).map((c) => (
                    <SelectItem key={c} value={c}>
                      {continentLabel(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Pref>
            <Pref title={t("time.region")}>
              <Select value={reg} onValueChange={setRegion}>
                <SelectTrigger className="w-48" aria-label={t("time.region")}>
                  <SelectValue placeholder={t("time.pick_region")} />
                </SelectTrigger>
                <SelectContent>
                  {regions.map(([value, offset, label]) => (
                    <SelectItem key={value} value={value}>
                      {(label ?? value).replace(/_/g, " ")} <span className="text-muted-foreground">· {utcOffset(offset)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Pref>
            <Pref title={t("time.router_clock")}>
              <span className="font-mono text-xs">{[data?.date, data?.time].filter(Boolean).join(" ") || "—"}</span>
            </Pref>
            <div className="flex justify-end pt-3">
              <Button size="sm" onClick={save} disabled={!changed || busy}>
                {busy && <Spinner size="sm" />} {t("action.save")}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default function SystemPage() {
  const { t, lang, setLang } = useI18n()
  const { theme, setTheme } = useTheme()
  const session = useSession()
  const overview = useOverview()
  const [refresh, setRefresh] = useState(String(getRefreshMs()))
  const master = overview.data?.nodes.find((n) => n.role === "master")

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.system")} description={t("system.description")} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
        <Card className="gap-2">
          <CardHeader>
            <CardTitle className="text-sm font-medium">{t("system.preferences")}</CardTitle>
            <CardDescription>{t("system.preferences_hint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Pref title={t("lang.label")}>
              <Select value={lang} onValueChange={(v) => setLang(v as Lang)}>
                <SelectTrigger className="w-40" aria-label={t("lang.label")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pt">Português (PT)</SelectItem>
                  <SelectItem value="en">English</SelectItem>
                </SelectContent>
              </Select>
            </Pref>
            <Pref title={t("theme.label")}>
              <Select value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
                <SelectTrigger className="w-40" aria-label={t("theme.label")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="light">{t("theme.light")}</SelectItem>
                  <SelectItem value="dark">{t("theme.dark")}</SelectItem>
                  <SelectItem value="system">{t("theme.system")}</SelectItem>
                </SelectContent>
              </Select>
            </Pref>
            <Pref title={t("system.refresh")} hint={t("system.refresh_hint")}>
              <Select
                value={refresh}
                onValueChange={(v) => {
                  setRefresh(v)
                  try {
                    localStorage.setItem("refreshMs", v)
                  } catch {
                    /* storage blocked */
                  }
                }}
              >
                <SelectTrigger className="w-40" aria-label={t("system.refresh")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[3, 5, 10, 30].map((s) => (
                    <SelectItem key={s} value={String(s * 1000)}>
                      {t("system.seconds", { n: s })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Pref>
          </CardContent>
        </Card>
        <TimeZoneCard />
        </div>

        <div className="space-y-4">
          <Card className="gap-2">
            <CardHeader>
              <CardTitle className="text-sm font-medium">{t("system.about")}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              {(
                [
                  [t("system.router"), session.data?.host],
                  [t("system.model"), master?.model],
                  ["Firmware", master?.firmwareVersion],
                  [t("system.monitoring"), overview.data?.trackingSince ? formatDuration(Date.now() - overview.data.trackingSince) : undefined],
                  [t("system.storage"), session.data?.storage === "file" ? t("system.storage_file") : session.data?.storage ? t("system.storage_memory") : undefined],
                ] as [string, string | undefined][]
              ).map(([k, v]) => (
                <div key={k} className="flex min-h-9 items-center justify-between gap-4 border-b last:border-0">
                  <span className="shrink-0 text-muted-foreground">{k}</span>
                  <span className="min-w-0 truncate font-mono text-xs">{v || "—"}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <ModeCard />
          <Card className="gap-2">
            <CardHeader>
              <CardTitle className="text-sm font-medium">{t("system.maintenance")}</CardTitle>
              <CardDescription>{t("system.maintenance_hint")}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <div className="text-sm text-muted-foreground">{t("system.maintenance_warn")}</div>
              <RebootButton all label={t("reboot.network")} />
            </CardContent>
          </Card>
          <MaintenanceCard />
          <NotificationsCard />
        </div>
      </div>
      {session.data?.rawConsole !== false && <ApiConsole />}
    </div>
  )
}

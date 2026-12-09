import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Gauge } from "lucide-react"
import { toast } from "sonner"
import type { SpeedTestResult } from "../../shared/types"
import { ApiError, api, useSpeedTest } from "@/lib/api"
import { formatClock, formatMs, timeAgo } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/spinner"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ChartTooltipBox } from "./ThroughputChart"

const tick = { fontSize: 11, fill: "var(--muted-foreground)" }

export const formatMbps = (v: number) => `${v >= 100 ? Math.round(v) : v.toFixed(1)} Mbps`

/** Account problems are shown by the account form on the page; only other errors show here. */
const accountProblem = (e: unknown) => e instanceof ApiError && (e.key === "tmp_auth_failed" || e.key === "tmp_account_required")

/** Starts a test on the router and follows it until it finishes. */
export function SpeedTestButton() {
  const { t } = useI18n()
  const q = useSpeedTest()
  const qc = useQueryClient()
  const start = useMutation({
    mutationFn: api.startSpeedTest,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["speedtest"] }),
    onError: (e) => toast.error(t("speed.failed"), { description: errorText(t, e) }),
  })
  if (q.data?.status !== "ready") return null
  const running = q.data.running
  return (
    <Button size="sm" variant="outline" disabled={!!running || start.isPending} onClick={() => start.mutate()}>
      {running || start.isPending ? <Spinner size="sm" /> : <Gauge className="size-3.5" />}
      {running === "start" || (start.isPending && !running) ? t("speed.starting") : running === "down" ? t("speed.testing_down") : running === "up" ? t("speed.testing_up") : t("speed.run")}
    </Button>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-xl font-semibold tracking-tight">{value}</div>
    </div>
  )
}

/** The router's last speed test and the results the dashboard has kept. */
export function SpeedTestPanel() {
  const { t, locale } = useI18n()
  const q = useSpeedTest()
  if (q.error && !accountProblem(q.error)) return <p className="mb-4 text-sm text-critical-ink">{t("speed.read_failed", { error: errorText(t, q.error) })}</p>
  if (q.data?.status !== "ready") return null
  const { latest, history } = q.data
  return (
    <div className="mb-5 border-b pb-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">{t("speed.title")}</h3>
        <span className="text-xs text-muted-foreground">{latest ? t("speed.tested", { when: timeAgo(latest.at, locale) }) : t("speed.never")}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Stat label={t("common.download")} value={latest ? formatMbps(latest.down) : "—"} />
        <Stat label={t("common.upload")} value={latest ? formatMbps(latest.up) : "—"} />
        <Stat label={t("speed.ping")} value={formatMs(latest?.ping)} />
        <Stat label={t("speed.jitter")} value={formatMs(latest?.jitter)} />
      </div>
      {history.length >= 2 && <SpeedHistoryChart history={history} />}
      <p className="mt-2 text-xs text-muted-foreground">{t("speed.note")}</p>
    </div>
  )
}

function SpeedHistoryChart({ history }: { history: SpeedTestResult[] }) {
  const { t, locale } = useI18n()
  // Within two days the time tells the tests apart; beyond that, the date.
  const span = history[history.length - 1].at - history[0].at
  const xTick = (v: number) =>
    span < 2 * 86_400_000 ? formatClock(v, locale, false) : new Date(v).toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })
  const yTick = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10} G` : `${v} M`)
  return (
    <div className="mt-4">
      <ResponsiveContainer width="100%" height={140}>
        <LineChart data={history} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="at" type="number" domain={["dataMin", "dataMax"]} tickFormatter={xTick} tick={tick} tickLine={false} axisLine={false} minTickGap={48} />
          <YAxis width={48} tickFormatter={yTick} tick={tick} tickLine={false} axisLine={false} allowDecimals={false} domain={[0, (max: number) => Math.ceil(max * 1.15)]} />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4 }}
            content={({ active, payload }) => {
              const s = payload?.[0]?.payload as SpeedTestResult | undefined
              if (!active || !s) return null
              return (
                <ChartTooltipBox
                  title={new Date(s.at).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}
                  rows={[
                    { color: "var(--chart-1)", label: t("common.download"), value: formatMbps(s.down) },
                    { color: "var(--chart-2)", label: t("common.upload"), value: formatMbps(s.up) },
                  ]}
                />
              )
            }}
          />
          <Line type="monotone" dataKey="down" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
          <Line type="monotone" dataKey="up" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

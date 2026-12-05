import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { LatencyInfo } from "../../shared/types"
import { formatClock, formatMs } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { ChartTooltipBox } from "./ThroughputChart"

const tick = { fontSize: 11, fill: "var(--muted-foreground)" }

/** Single series (best TCP connect time). Failed probes are left as gaps rather than drawn as zero. */
export function LatencyChart({ history, height = 180 }: { history: LatencyInfo["history"]; height?: number }) {
  const { t, locale } = useI18n()
  if (history.length < 2) {
    return (
      <div style={{ height }} className="grid place-items-center text-sm text-muted-foreground">
        {t("chart.collecting_latency")}
      </div>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={history} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis
          dataKey="t"
          type="number"
          domain={["dataMin", "dataMax"]}
          tickFormatter={(v) => formatClock(v, locale, false)}
          tick={tick}
          tickLine={false}
          axisLine={false}
          minTickGap={48}
        />
        <YAxis width={44} tickFormatter={(v) => `${v}`} unit=" ms" tick={tick} tickLine={false} axisLine={false} allowDecimals={false} domain={[0, (max: number) => Math.max(10, Math.ceil(max * 1.25))]} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4 }}
          content={({ active, payload }) => {
            const s = payload?.[0]?.payload as LatencyInfo["history"][number] | undefined
            if (!active || !s) return null
            return (
              <ChartTooltipBox
                title={formatClock(s.t, locale)}
                rows={[{ color: "var(--chart-3)", label: t("internet.latency"), value: s.ms === null ? t("internet.no_reply") : formatMs(s.ms) }]}
              />
            )
          }}
        />
        <Area
          type="monotone"
          dataKey="ms"
          stroke="var(--chart-3)"
          strokeWidth={2}
          fill="var(--chart-3)"
          fillOpacity={0.1}
          connectNulls={false}
          isAnimationActive={false}
          activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

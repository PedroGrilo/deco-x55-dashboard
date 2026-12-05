import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { Sample } from "@/lib/api"
import { formatClock, formatRate, formatRateShort } from "@/lib/format"
import { useI18n } from "@/lib/i18n"

const tick = { fontSize: 11, fill: "var(--muted-foreground)" }

export function ChartTooltipBox({ title, rows }: { title: string; rows: { color: string; label: string; value: string }[] }) {
  return (
    <div className="glass rounded-lg px-3 py-2 text-xs" style={{ backgroundColor: "var(--glass-strong)" }}>
      <div className="mb-1 text-muted-foreground tabular">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: r.color }} />
          {r.label}
          <span className="ml-auto pl-4 font-medium tabular">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

/** Download and upload share one axis (same unit); 2px lines over a light wash. */
export function ThroughputChart({ data, height = 240 }: { data: Sample[]; height?: number }) {
  const { t, locale } = useI18n()
  if (data.length < 2) {
    return (
      <div style={{ height }} className="grid place-items-center text-sm text-muted-foreground">
        {t("chart.collecting")}
      </div>
    )
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} accessibilityLayer>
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
        <YAxis width={44} tickFormatter={(v) => formatRateShort(v)} tick={tick} tickLine={false} axisLine={false} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4 }}
          content={({ active, payload }) => {
            const s = payload?.[0]?.payload as Sample | undefined
            if (!active || !s) return null
            return (
              <ChartTooltipBox
                title={formatClock(s.t, locale)}
                rows={[
                  { color: "var(--chart-1)", label: t("common.download"), value: formatRate(s.down) },
                  { color: "var(--chart-2)", label: t("common.upload"), value: formatRate(s.up) },
                ]}
              />
            )
          }}
        />
        <Area type="monotone" dataKey="down" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.1} isAnimationActive={false} activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} />
        <Area type="monotone" dataKey="up" stroke="var(--chart-2)" strokeWidth={2} fill="var(--chart-2)" fillOpacity={0.1} isAnimationActive={false} activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

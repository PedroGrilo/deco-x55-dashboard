/** Trend adornment for stat tiles: a thin line with the latest point marked. Decorative, so hidden from AT. */
export function Sparkline({ data, color = "var(--chart-1)", height = 32, className }: { data: number[]; color?: string; height?: number; className?: string }) {
  const W = 120
  const pts = data.slice(-40)
  if (pts.length < 2) return <div style={{ height }} className={className} />
  // A trend cue, not a measurement: scaled to its own range, and a flat series sits mid-height.
  const max = Math.max(...pts)
  const min = Math.min(...pts)
  const span = max - min
  const pad = 5
  const y = (v: number) => (span ? height - pad - ((v - min) / span) * (height - pad * 2) : height / 2)
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * (W - pad * 2) + pad, y(v)] as const)
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ")
  const [lx, ly] = xy[xy.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className={className} style={{ height, width: "100%" }} aria-hidden>
      <path d={`${line} L${lx.toFixed(1)},${height} L${xy[0][0].toFixed(1)},${height} Z`} fill={color} opacity={0.1} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {/* zero-length round-capped strokes stay circular even though the viewBox is stretched */}
      <path d={`M${lx.toFixed(1)},${ly.toFixed(1)} l0.001,0`} stroke="var(--surface)" strokeWidth={9} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <path d={`M${lx.toFixed(1)},${ly.toFixed(1)} l0.001,0`} stroke={color} strokeWidth={5.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

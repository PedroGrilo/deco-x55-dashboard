/** 90 -> "1 h 30 min", 45 -> "45 min", 120 -> "2 h" */
export function formatMinutes(m: number): string {
  const h = Math.floor(m / 60)
  const r = m % 60
  if (!h) return `${r} min`
  return r ? `${h} h ${r} min` : `${h} h`
}

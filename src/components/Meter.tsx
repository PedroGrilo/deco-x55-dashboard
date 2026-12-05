import { cn } from "@/lib/utils"

/** Fill carries severity; the track is a lighter step of the same colour. `value` is 0..1. */
export function Meter({ value, label, className }: { value: number; label: string; className?: string }) {
  const v = Math.min(Math.max(value, 0), 1)
  const tone = v >= 0.9 ? "critical" : v >= 0.75 ? "warning" : "brand"
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn(
        "h-2 w-full overflow-hidden rounded-full",
        tone === "brand" && "bg-brand/18",
        tone === "warning" && "bg-warning/22",
        tone === "critical" && "bg-critical/20",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          tone === "brand" && "bg-brand",
          tone === "warning" && "bg-warning",
          tone === "critical" && "bg-critical",
        )}
        style={{ width: `${v * 100}%` }}
      />
    </div>
  )
}

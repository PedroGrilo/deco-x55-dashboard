import { crossesMidnight, minutesToTime, timeToMinutes } from "../../../shared/wifi"
import { useI18n } from "@/lib/i18n"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** A daily window, start and end as minutes since midnight. */
export function TimeWindow({
  id,
  start,
  end,
  onChange,
  startLabel,
  endLabel,
  disabled,
}: {
  id: string
  start: number
  end: number
  onChange: (start: number, end: number) => void
  startLabel: string
  endLabel: string
  disabled?: boolean
}) {
  const { t } = useI18n()
  const set = (which: "start" | "end", v: string) => {
    const m = timeToMinutes(v)
    if (m === null) return
    onChange(which === "start" ? m : start, which === "end" ? m : end)
  }
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-start`}>{startLabel}</Label>
          <Input id={`${id}-start`} type="time" step={60} value={minutesToTime(start)} onChange={(e) => set("start", e.target.value)} disabled={disabled} className="font-mono" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-end`}>{endLabel}</Label>
          <Input id={`${id}-end`} type="time" step={60} value={minutesToTime(end)} onChange={(e) => set("end", e.target.value)} disabled={disabled} className="font-mono" required />
        </div>
      </div>
      {start === end ? (
        <p className="text-xs text-critical-ink">{t("wadv.same_time")}</p>
      ) : (
        crossesMidnight(start, end) && <p className="text-xs text-muted-foreground">{t("wadv.next_day", { time: minutesToTime(end) })}</p>
      )}
    </div>
  )
}

import { useState } from "react"
import { Lightbulb, LightbulbOff, Moon } from "lucide-react"
import { toast } from "sonner"
import type { LedMode, LedSettings, LedUpdate } from "../../../shared/types"
import { minutesToTime } from "../../../shared/wifi"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"
import { TimeWindow } from "./TimeWindow"

const KEYS = ["wifi-advanced"]
const MODES: { mode: LedMode; icon: typeof Lightbulb }[] = [
  { mode: "on", icon: Lightbulb },
  { mode: "night", icon: Moon },
  { mode: "off", icon: LightbulbOff },
]

/** The Decos' status lights: always on, always off, or off during the night. */
export function LedCard({ led }: { led: LedSettings }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setLed, KEYS)
  const [mode, setMode] = useState<LedMode>(led.mode)
  const [win, setWin] = useState({ start: led.start, end: led.end })
  const [seen, setSeen] = useState(led)
  if (JSON.stringify(seen) !== JSON.stringify(led)) {
    setSeen(led)
    setMode(led.mode)
    setWin({ start: led.start, end: led.end })
  }
  const nightChanged = mode === "night" && (led.mode !== "night" || win.start !== led.start || win.end !== led.end)

  const apply = (u: LedUpdate) =>
    save.mutate(u, {
      onSuccess: () =>
        toast.success(u.mode === "night" ? t("wadv.led_night_on", { start: minutesToTime(u.start!), end: minutesToTime(u.end!) }) : t(u.mode === "on" ? "wadv.led_on" : "wadv.led_off")),
      onError: (e) => {
        setMode(led.mode)
        toast.error(t("net.save_failed"), { description: errorText(t, e) })
      },
    })

  return (
    <SettingsCard icon={Lightbulb} title={t("wadv.led")} extra={save.isPending && <Spinner size="sm" />}>
      <p className="text-sm text-muted-foreground">{t("wadv.led_hint")}</p>
      <div role="radiogroup" aria-label={t("wadv.led")} className="mt-4 grid grid-cols-3 gap-2">
        {MODES.map(({ mode: m, icon: Icon }) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={save.isPending}
            onClick={() => {
              setMode(m)
              // On and off apply straight away; night mode waits for the times.
              if (m !== "night" && m !== led.mode) apply({ mode: m })
            }}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-xs font-medium transition-colors disabled:opacity-60",
              mode === m ? "border-brand/50 bg-brand/10 text-foreground" : "text-muted-foreground hover:bg-muted/60",
            )}
          >
            <Icon className={cn("size-4", mode === m && "text-brand")} />
            {t(`wadv.led_${m}_label` as const)}
          </button>
        ))}
      </div>
      {mode === "night" && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (win.start !== win.end && !save.isPending) apply({ mode: "night", ...win })
          }}
        >
          <TimeWindow
            id="led-night"
            start={win.start}
            end={win.end}
            onChange={(start, end) => setWin({ start, end })}
            startLabel={t("wadv.led_off_from")}
            endLabel={t("wadv.on_at")}
            disabled={save.isPending}
          />
          {nightChanged && (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={save.isPending}
                onClick={() => {
                  setMode(led.mode)
                  setWin({ start: led.start, end: led.end })
                }}
              >
                {t("action.cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={win.start === win.end || save.isPending}>
                {t("action.save")}
              </Button>
            </div>
          )}
        </form>
      )}
      {led.individual && <p className="mt-3 rounded-lg bg-brand/10 p-3 text-xs">{t("wadv.led_individual")}</p>}
    </SettingsCard>
  )
}

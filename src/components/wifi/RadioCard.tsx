import { Radar } from "lucide-react"
import { toast } from "sonner"
import type { WifiAdvancedSettings } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import type { TKey } from "@/lib/locales/pt"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { SettingsCard } from "@/components/network/parts"

const KEYS = ["wifi-advanced"]

function Toggle({ label, hint, enable, onChange, pending }: { label: string; hint: string; enable: boolean; onChange: (v: boolean) => void; pending: boolean }) {
  return (
    <div className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <Switch checked={enable} disabled={pending} aria-label={label} onCheckedChange={onChange} />
    </div>
  )
}

/** Fast Roaming (802.11r) and beamforming: plain on/off switches for the whole mesh. */
export function RadioCard({ fastRoaming, beamforming }: Pick<WifiAdvancedSettings, "fastRoaming" | "beamforming">) {
  const { t } = useI18n()
  const roam = useRouterMutation(api.setFastRoaming, KEYS)
  const beam = useRouterMutation(api.setBeamforming, KEYS)
  const done = (on: TKey, off: TKey) => ({
    onSuccess: (_: unknown, v: boolean) => toast.success(t(v ? on : off)),
    onError: (e: Error) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
  })
  return (
    <SettingsCard icon={Radar} title={t("wadv.radio")} extra={(roam.isPending || beam.isPending) && <Spinner size="sm" />}>
      <div className="divide-y">
        {fastRoaming && (
          <Toggle
            label={t("wadv.roaming")}
            hint={t("wadv.roaming_hint")}
            enable={roam.isPending ? roam.variables : fastRoaming.enable}
            pending={roam.isPending}
            onChange={(v) => roam.mutate(v, done("wadv.roaming_on", "wadv.roaming_off"))}
          />
        )}
        {beamforming && (
          <Toggle
            label={t("wadv.beamforming")}
            hint={t("wadv.beamforming_hint")}
            enable={beam.isPending ? beam.variables : beamforming.enable}
            pending={beam.isPending}
            onChange={(v) => beam.mutate(v, done("wadv.beamforming_on", "wadv.beamforming_off"))}
          />
        )}
      </div>
    </SettingsCard>
  )
}

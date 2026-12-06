import { useState } from "react"
import { Waypoints } from "lucide-react"
import { toast } from "sonner"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, isKey, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountForm } from "@/components/AccountForm"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { useNetworkSettings } from "./parts"

/** Same fallback as the server: X-series Decos offer router and access point mode. */
const fallback = (mode: string) => (["Router", "AP"].includes(mode) ? ["Router", "AP"] : [])

/** Router mode (the Deco runs the network) or access point mode (another router does; the Deco only adds Wi-Fi). */
export function ModeCard() {
  const { t } = useI18n()
  const { data, error, isPending, needsAccount, accountError } = useNetworkSettings()
  const [target, setTarget] = useState<string | null>(null)
  const [restarting, setRestarting] = useState<{ mode: string; seconds: number } | null>(null)
  // The Deco restarts after this: don't hold the result back waiting for a read that can't answer.
  const save = useRouterMutation(api.setMode, ["network"], { wait: false })
  const mode = data?.mode
  const modes = mode ? (mode.available.length ? mode.available : fallback(mode.mode)) : []
  const name = (m: string) => (isKey(`mode.${m}`) ? t(`mode.${m}` as never) : m)
  const hint = (m: string) => (isKey(`mode.${m}_hint`) ? t(`mode.${m}_hint` as never) : "")

  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Waypoints className="size-4 text-muted-foreground" /> {t("mode.title")}
        </CardTitle>
        <CardDescription>{t("mode.hint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-24" />
        ) : needsAccount ? (
          <AccountForm hint={t("net.account_hint")} error={accountError ? error : undefined} onDone={() => {}} />
        ) : error ? (
          <p className="text-sm text-critical-ink">{errorText(t, error)}</p>
        ) : !mode ? (
          <p className="text-sm text-muted-foreground">{t("mode.unavailable")}</p>
        ) : (
          <div className="space-y-2">
            {modes.map((m) => {
              const current = m === mode.mode
              return (
                <div key={m} className={`flex items-center justify-between gap-4 rounded-lg border p-3 ${current ? "border-primary/40 bg-primary/5" : ""}`}>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{name(m)}</div>
                    {hint(m) && <div className="text-xs text-muted-foreground">{hint(m)}</div>}
                  </div>
                  {current ? (
                    <span className="shrink-0 text-xs font-medium text-muted-foreground">{t("mode.current")}</span>
                  ) : (
                    <Button size="sm" variant="outline" className="shrink-0" disabled={save.isPending || !!restarting} onClick={() => setTarget(m)}>
                      {save.isPending && save.variables === m && <Spinner size="sm" />} {t("mode.switch")}
                    </Button>
                  )}
                </div>
              )
            })}
            {restarting && (
              <p className="rounded-lg bg-warning/18 p-3 text-xs text-warning-ink">
                {t(restarting.mode === "AP" ? "mode.restarting_ap" : "mode.restarting", { s: restarting.seconds })}
              </p>
            )}
          </div>
        )}
      </CardContent>
      <ConfirmAction
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        destructive
        title={t("mode.confirm", { mode: target ? name(target) : "" })}
        description={
          target === "AP" ? (
            <>
              <p>{t("mode.confirm_ap_1")}</p>
              <p>{t("mode.confirm_ap_2")}</p>
              <p>{t("mode.confirm_restart")}</p>
            </>
          ) : (
            <>
              <p>{t("mode.confirm_router_1")}</p>
              <p>{t("mode.confirm_restart")}</p>
            </>
          )
        }
        confirm={t("mode.switch")}
        onConfirm={() => {
          const m = target
          setTarget(null)
          if (!m) return
          save.mutate(m, {
            onSuccess: (r) => {
              if (r.rebootSeconds > 0) setRestarting({ mode: m, seconds: r.rebootSeconds })
              toast.success(t("mode.switched", { mode: name(m) }))
            },
            onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
          })
        }}
      />
    </Card>
  )
}

import { useState } from "react"
import { toast } from "sonner"
import type { SecurityMode, SecurityUpdate, WifiSecurity } from "../../../shared/types"
import { isOpenMode, WPA_PASSPHRASE } from "../../../shared/wifi"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n, type TFn } from "@/lib/i18n"
import { isKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/spinner"
import { Field } from "@/components/network/parts"

const KEYS = ["wifi-advanced"]

/** "WPA2/WPA3-Personal" and so on; an unknown mode shows as the router names it. */
export function securityLabel(t: TFn, mode: string): string {
  const k = `wadv.sec_${mode.replace("+", "_")}`
  return isKey(k) ? t(k) : mode || "—"
}

export function SecurityDialog({
  network,
  security,
  open,
  onOpenChange,
}: {
  network: SecurityUpdate["network"]
  security: WifiSecurity
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setSecurity, KEYS)
  const [mode, setMode] = useState<SecurityMode>((security.modes as string[]).includes(security.mode) ? (security.mode as SecurityMode) : security.modes[0])
  const [password, setPassword] = useState("")
  // Leaving an open network needs a password: the router has none to keep.
  const needsPassword = isOpenMode(security.mode) && !isOpenMode(mode)
  const passwordInvalid = needsPassword && !WPA_PASSPHRASE.test(password)
  const changed = mode !== security.mode

  const submit = () => {
    if (!changed || passwordInvalid || save.isPending) return
    save.mutate(
      { network, mode, ...(needsPassword ? { password } : {}) },
      {
        onSuccess: () => {
          toast.success(t("wadv.sec_saved", { mode: securityLabel(t, mode) }), { description: t("wifi.applied_hint") })
          onOpenChange(false)
        },
        onError: (e) => toast.error(t("wifi.rejected"), { description: errorText(t, e) }),
      },
    )
  }

  const warning = mode === "wpa3" ? t("wadv.sec_warn_wpa3") : mode === "none" ? t("wadv.sec_warn_none") : mode === "owe" ? t("wadv.sec_warn_owe") : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{network === "host" ? t("wadv.sec_title_main") : t("wadv.sec_title_guest")}</DialogTitle>
          <DialogDescription>{t("wadv.sec_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div role="radiogroup" aria-label={t("wadv.security")} className="space-y-1.5">
            {security.modes.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                aria-label={securityLabel(t, m)}
                disabled={save.isPending}
                onClick={() => setMode(m)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                  mode === m ? "border-brand bg-brand/8" : "hover:bg-muted/70",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span className={cn("size-4 shrink-0 rounded-full border", mode === m ? "border-[5px] border-brand" : "border-muted-foreground/50")} />
                  <span className="font-medium">{securityLabel(t, m)}</span>
                </span>
                {m === "wpa3+wpa2" && <span className="text-xs text-muted-foreground">{t("wadv.sec_recommended")}</span>}
              </button>
            ))}
          </div>
          {warning && <p className="rounded-lg bg-warning/12 px-3 py-2 text-xs text-warning-ink">{warning}</p>}
          {needsPassword && (
            <Field
              id="sec-pw"
              label={t("common.password")}
              value={password}
              onChange={setPassword}
              maxLength={63}
              error={password && passwordInvalid ? t("wifi.password_min") : null}
              hint={t("wadv.sec_password_hint")}
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={!changed || passwordInvalid || save.isPending}>
              {save.isPending && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

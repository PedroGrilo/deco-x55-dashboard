import { useState } from "react"
import { toast } from "sonner"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/spinner"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** E-mail form: the router's local app channel logs in with the TP-Link account (e-mail + the password used to sign in here). */
export function AccountForm({ initial, error, onDone, onCancel, hint }: { initial?: string; error?: unknown; onDone: () => void; onCancel?: () => void; hint?: string }) {
  const { t } = useI18n()
  const [email, setEmail] = useState(initial ?? "")
  const save = useRouterMutation((e: string) => api.setAccount(e), ["port-forwarding", "network", "wifi-advanced", "parental", "maintenance", "mesh", "client-mesh", "vpn"])
  const ok = EMAIL.test(email.trim())

  return (
    <form
      className="max-w-md space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ok || save.isPending) return
        save.mutate(email.trim(), {
          onSuccess: () => {
            toast.success(t("pf.account_ok"))
            onDone()
          },
        })
      }}
    >
      <p className="text-sm text-muted-foreground">{hint ?? t("pf.account_hint")}</p>
      <div className="space-y-2">
        <Label htmlFor="pf-email">{t("pf.account_email")}</Label>
        <Input id="pf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="username" maxLength={254} />
      </div>
      {(save.error ?? error) != null && <p className="text-sm text-critical-ink">{errorText(t, save.error ?? error)}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={!ok || save.isPending}>
          {save.isPending && <Spinner size="sm" />} {t("pf.account_connect")}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("action.cancel")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("pf.account_note")}</p>
    </form>
  )
}

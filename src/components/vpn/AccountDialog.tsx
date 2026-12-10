import { useState } from "react"
import { toast } from "sonner"
import { VPN_TEXT_MAX, VPN_USERNAME } from "../../../shared/vpn"
import type { VpnAccount, VpnAccountInput, VpnType } from "../../../shared/types"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/spinner"

/** A PPTP / L2TP login, or a WireGuard peer (a name only: the Deco picks its address and keys). */
export function AccountDialog({
  type,
  account,
  onOpenChange,
  save,
}: {
  type: VpnType
  account?: VpnAccount
  onOpenChange: (open: boolean) => void
  save: (u: VpnAccountInput) => Promise<unknown>
}) {
  const { t } = useI18n()
  const wg = type === "wireguardvpn"
  const [username, setUsername] = useState(account?.username ?? "")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const userOk = VPN_USERNAME.test(username)
  const valid = userOk && (wg || !!account || password.length > 0)

  async function submit() {
    setBusy(true)
    try {
      await save(password && !wg ? { username, password } : { username })
      toast.success(t("vpn.account_saved"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("vpn.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  const title = account
    ? t(wg ? "vpn.peer_title_edit" : "vpn.account_title_edit", { name: account.username })
    : t(wg ? "vpn.peer_title_add" : "vpn.account_title_add")
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && valid) submit()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="va-user">{t(wg ? "vpn.peer_name" : "vpn.username")}</Label>
            <Input id="va-user" value={username} onChange={(e) => setUsername(e.target.value.trim())} maxLength={VPN_TEXT_MAX} autoComplete="off" aria-invalid={!!username && !userOk} />
            <p className="text-xs text-muted-foreground">{t("vpn.username_hint")}</p>
          </div>
          {!wg && (
            <div className="space-y-1.5">
              <Label htmlFor="va-pass">{t("common.password")}</Label>
              <Input
                id="va-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={VPN_TEXT_MAX}
                autoComplete="new-password"
                placeholder={account ? t("vpn.secret_keep") : undefined}
              />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !valid}>
              {busy && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

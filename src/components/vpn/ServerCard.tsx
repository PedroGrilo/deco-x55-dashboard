import { useState } from "react"
import { Download, Pencil, Plus, QrCode, Trash2, Unplug } from "lucide-react"
import { toast } from "sonner"
import type { VpnAccount, VpnServer } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"
import { StatusDot } from "@/components/StatusDot"
import { AccountDialog } from "./AccountDialog"
import { downloadText, vpnTypeKey } from "./format"
import { PeerQrDialog } from "./PeerQrDialog"

const KEY = ["vpn"]

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto text-right font-mono text-xs">{value}</span>
    </div>
  )
}

export function ServerCard({ server, onEdit, onRemove }: { server: VpnServer; onEdit: () => void; onRemove: () => void }) {
  const { t } = useI18n()
  const s = server
  const wg = s.type === "wireguardvpn"
  const hasAccounts = s.type !== "openvpn"
  const enable = useRouterMutation(api.setVpnServerEnabled, KEY)
  const addAccount = useRouterMutation(api.addVpnAccount, KEY)
  const modifyAccount = useRouterMutation(api.modifyVpnAccount, KEY)
  const removeAccount = useRouterMutation(api.removeVpnAccount, KEY)
  const disconnect = useRouterMutation(api.disconnectVpn, KEY)
  const [editing, setEditing] = useState<{ account?: VpnAccount } | null>(null)
  const [removing, setRemoving] = useState<VpnAccount | null>(null)
  const [fetching, setFetching] = useState<"ovpn" | null>(null)
  const [qrFor, setQrFor] = useState<VpnAccount | null>(null)
  const on = enable.isPending ? enable.variables.enable : s.enable
  const full = s.accounts.length >= s.maxAccounts

  async function downloadOvpn() {
    setFetching("ovpn")
    const id = toast.loading(t("vpn.generating"))
    try {
      const f = await api.vpnConfig({ type: s.type })
      downloadText(f.filename, f.text)
      toast.success(t("vpn.downloaded", { file: f.filename }), { id })
    } catch (err) {
      toast.error(t("vpn.failed"), { id, description: errorText(t, err) })
    } finally {
      setFetching(null)
    }
  }

  const fail = (err: unknown) => toast.error(t("vpn.failed"), { description: errorText(t, err) })

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start gap-3">
        <div className="min-w-0 flex-1">
          <CardTitle className="flex items-center gap-2 truncate text-base">
            {s.name}
            {!s.name.toLowerCase().includes(t(vpnTypeKey(s.type)).split("/")[0].toLowerCase()) && <Badge variant="secondary">{t(vpnTypeKey(s.type))}</Badge>}
          </CardTitle>
          {s.connections.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{t("vpn.connections")}: {s.connections.length}</p>}
        </div>
        <Switch
          checked={on}
          disabled={enable.isPending}
          aria-label={s.name}
          onCheckedChange={(v) =>
            enable.mutate(
              { type: s.type, enable: v },
              { onSuccess: () => toast.success(t(v ? "vpn.server_on" : "vpn.server_off", { name: s.name })), onError: fail },
            )
          }
        />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          {s.type === "openvpn" && (
            <>
              <Detail label={t("vpn.port")} value={`${s.port} ${s.protocol?.toUpperCase()}`} />
              <Detail label={t("vpn.subnet")} value={s.subnet ?? ""} />
            </>
          )}
          {wg && (
            <>
              <Detail label={t("vpn.listen_port")} value={`${s.listenPort} UDP`} />
              <Detail label={t("vpn.tunnel_ip")} value={s.tunnelIp ?? ""} />
            </>
          )}
          {s.clientIp && <Detail label={t("vpn.client_ip")} value={s.clientIp} />}
          {s.access && <Detail label={t("vpn.access")} value={t(s.access === "home" ? "vpn.access_home" : "vpn.access_internet")} />}
        </div>

        {s.type === "openvpn" && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs text-muted-foreground">{t("vpn.ovpn_hint")}</p>
            <Button variant="outline" size="sm" disabled={!!fetching || !on} onClick={downloadOvpn}>
              {fetching ? <Spinner size="sm" /> : <Download className="size-3.5" />} {t("vpn.download_ovpn")}
            </Button>
          </div>
        )}

        {hasAccounts && (
          <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t(wg ? "vpn.peers" : "vpn.accounts")}</span>
              <Button variant="ghost" size="sm" disabled={full} title={full ? t("vpn.accounts_full", { n: s.maxAccounts }) : undefined} onClick={() => setEditing({})}>
                <Plus className="size-3.5" /> {t(wg ? "vpn.peer_add" : "vpn.account_add")}
              </Button>
            </div>
            {s.accounts.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t(wg ? "vpn.peers_empty" : "vpn.accounts_empty")}</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {s.accounts.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{a.username}</span>
                    {a.clientAddress && <span className="font-mono text-xs text-muted-foreground">{a.clientAddress}</span>}
                    {wg && (
                      <Button variant="ghost" size="icon" className="size-7" title={t("vpn.qr_show")} aria-label={t("vpn.qr_show")} disabled={!on} onClick={() => setQrFor(a)}>
                        <QrCode className="size-3.5" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="size-7" aria-label={t("action.edit")} onClick={() => setEditing({ account: a })}>
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-critical-ink" aria-label={t("vpn.account_remove_confirm", { name: a.username })} onClick={() => setRemoving(a)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {s.connections.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <span className="text-sm font-medium">{t("vpn.connections")}</span>
            <ul className="space-y-1">
              {s.connections.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  <StatusDot status="ok" />
                  <span className="min-w-0 flex-1 truncate">{c.account || c.ip}</span>
                  <span className="font-mono text-xs text-muted-foreground">{c.remoteIp}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    title={t("vpn.disconnect")}
                    aria-label={t("vpn.disconnect")}
                    disabled={disconnect.isPending}
                    onClick={() => disconnect.mutate({ type: s.type, id: c.id }, { onSuccess: () => toast.success(t("vpn.disconnected_toast", { name: c.account || c.ip })), onError: fail })}
                  >
                    <Unplug className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-1 border-t pt-3">
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil className="size-3.5" /> {t("action.edit")}
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-critical-ink" onClick={onRemove}>
            <Trash2 className="size-3.5" /> {t("vpn.server_remove")}
          </Button>
        </div>
      </CardContent>

      {editing && (
        <AccountDialog
          type={s.type}
          account={editing.account}
          onOpenChange={(o) => !o && setEditing(null)}
          save={(u) => (editing.account ? modifyAccount.mutateAsync({ type: s.type, id: editing.account.id, u }) : addAccount.mutateAsync({ type: s.type, u }))}
        />
      )}
      {qrFor && <PeerQrDialog accountId={qrFor.id} name={qrFor.username} onOpenChange={(o) => !o && setQrFor(null)} />}
      <ConfirmAction
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={t("vpn.account_remove_confirm", { name: removing?.username ?? "" })}
        description={<p>{t("vpn.account_remove_warn")}</p>}
        confirm={t("vpn.remove")}
        onConfirm={() => {
          const a = removing
          if (a) removeAccount.mutate({ type: s.type, id: a.id }, { onSuccess: () => toast.success(t("vpn.account_removed")), onError: fail })
        }}
      />
    </Card>
  )
}

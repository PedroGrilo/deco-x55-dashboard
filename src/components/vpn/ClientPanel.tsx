import { useState } from "react"
import { Check, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { Client, VpnClientServer, VpnState } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { clientIcon } from "@/lib/format"
import { errorText, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ConfirmAction } from "@/components/ConfirmAction"
import { StatusDot } from "@/components/StatusDot"
import { ClientServerDialog } from "./ClientServerDialog"
import { vpnTypeKey } from "./format"

const KEY = ["vpn"]

function statusKey(s: string) {
  return s === "connected" ? "vpn.status_connected" : s === "connecting" ? "vpn.status_connecting" : "vpn.status_disconnected"
}

function Devices({ chosen, clients, onToggle }: { chosen: string[]; clients: Client[]; onToggle: (mac: string, on: boolean) => void }) {
  const { t } = useI18n()
  const [filter, setFilter] = useState("")
  const known = new Set(clients.map((c) => c.mac))
  const rows = [...clients.map((c) => ({ mac: c.mac, client: c as Client | undefined })), ...chosen.filter((m) => !known.has(m)).map((mac) => ({ mac, client: undefined }))]
  const q = filter.trim().toLowerCase()
  const shown = q ? rows.filter((r) => `${r.client?.name ?? ""} ${r.mac} ${r.client?.ip ?? ""}`.toLowerCase().includes(q)) : rows
  return (
    <div className="space-y-2">
      <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("vpn.device_search")} aria-label={t("vpn.device_search")} autoComplete="off" />
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
        {shown.map(({ mac, client: c }) => {
          const on = chosen.includes(mac)
          const Icon = clientIcon(c?.clientType ?? "", c?.wired)
          return (
            <li key={mac}>
              <button type="button" className={cn("flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm hover:bg-muted/60", on && "bg-muted/40")} aria-pressed={on} onClick={() => onToggle(mac, !on)}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded border", on && "border-primary bg-primary text-primary-foreground")}>{on && <Check className="size-3" />}</span>
                <StatusDot status={c?.online ? "ok" : "off"} />
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{c?.name ?? mac}</span>
                <span className="font-mono text-xs text-muted-foreground">{c?.ip}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function ClientPanel({ client, clients }: { client: NonNullable<VpnState["client"]>; clients: Client[] }) {
  const { t } = useI18n()
  const { settings, servers, maxServers } = client
  const set = useRouterMutation(api.setVpnClient, KEY)
  const add = useRouterMutation(api.addVpnClientServer, KEY)
  const modify = useRouterMutation(api.modifyVpnClientServer, KEY)
  const remove = useRouterMutation(api.removeVpnClientServer, KEY)
  const [editing, setEditing] = useState<{ server?: VpnClientServer } | null>(null)
  const [removing, setRemoving] = useState<VpnClientServer | null>(null)
  const fail = (err: unknown) => toast.error(t("vpn.failed"), { description: errorText(t, err) })
  const saved = () => toast.success(t("vpn.client_saved"))
  const full = servers.length >= maxServers
  const enabled = set.isPending && set.variables.enable !== undefined ? set.variables.enable : settings.enable
  const current = servers.find((s) => s.id === settings.serverId)

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="gap-4">
        <CardHeader className="flex flex-row items-start gap-3">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base">{t("vpn.client_enable")}</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {enabled && current ? `${t("vpn.client_on")} · ${current.name} · ${t(statusKey(current.status))}` : t("vpn.client_off")}
            </p>
          </div>
          <Switch
            checked={enabled}
            disabled={set.isPending || !settings.serverId}
            aria-label={t("vpn.client_enable")}
            onCheckedChange={(v) => set.mutate({ enable: v }, { onSuccess: () => toast.success(t(v ? "vpn.client_on" : "vpn.client_off")), onError: fail })}
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="vc-server">{t("vpn.client_server")}</Label>
            <Select value={settings.serverId ?? ""} onValueChange={(id) => set.mutate({ serverId: id }, { onSuccess: saved, onError: fail })} disabled={set.isPending || servers.length === 0}>
              <SelectTrigger id="vc-server" className="w-full">
                <SelectValue placeholder={t("vpn.client_pick")} />
              </SelectTrigger>
              <SelectContent>
                {servers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-start gap-3">
            <Switch id="vc-kill" checked={settings.killSwitch} disabled={set.isPending} onCheckedChange={(v) => set.mutate({ killSwitch: v }, { onSuccess: saved, onError: fail })} />
            <div className="flex-1">
              <Label htmlFor="vc-kill" className="font-normal">
                {t("vpn.kill_switch")}
              </Label>
              <p className="text-xs text-muted-foreground">{t("vpn.kill_switch_hint")}</p>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="vc-scope">{t("vpn.scope")}</Label>
              <Select value={settings.scope} onValueChange={(v) => set.mutate({ scope: v as "all" | "list" }, { onSuccess: saved, onError: fail })} disabled={set.isPending}>
                <SelectTrigger id="vc-scope" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("vpn.scope_all")}</SelectItem>
                  <SelectItem value="list">{t("vpn.scope_list")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {settings.scope === "list" && (
              <>
                <p className="text-xs text-muted-foreground">{t("vpn.scope_count", { n: settings.clients.length })}</p>
                <Devices
                  chosen={settings.clients}
                  clients={clients}
                  onToggle={(mac, on) => set.mutate(on ? { add: [mac] } : { remove: [mac] }, { onError: fail })}
                />
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardHeader className="flex flex-row items-center gap-3">
          <CardTitle className="flex-1 text-base">{t("vpn.client_servers")}</CardTitle>
          <Button size="sm" variant="outline" disabled={full} title={full ? t("vpn.cs_full", { n: maxServers }) : undefined} onClick={() => setEditing({})}>
            <Plus className="size-3.5" /> {t("vpn.cs_add")}
          </Button>
        </CardHeader>
        <CardContent>
          {servers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("vpn.client_servers_empty")}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {servers.map((s) => (
                <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                  <StatusDot status={s.status === "connected" ? "ok" : s.status === "connecting" ? "warn" : "off"} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-sm">
                      {s.name}
                      {s.id === settings.serverId && <Badge variant="secondary">{t("vpn.cs_in_use")}</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t(vpnTypeKey(s.type))}
                      {s.address && ` · ${s.address}`}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="size-7" aria-label={t("action.edit")} onClick={() => setEditing({ server: s })}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-critical-ink" aria-label={t("vpn.cs_remove_confirm", { name: s.name })} onClick={() => setRemoving(s)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {editing && (
        <ClientServerDialog
          server={editing.server}
          onOpenChange={(o) => !o && setEditing(null)}
          save={(u) => (editing.server ? modify.mutateAsync({ id: editing.server.id, u }) : add.mutateAsync(u))}
        />
      )}
      <ConfirmAction
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={t("vpn.cs_remove_confirm", { name: removing?.name ?? "" })}
        description={removing?.id === settings.serverId && settings.enable ? <p>{t("err.vpn_in_use")}</p> : <p>{t("vpn.cs_remove_warn")}</p>}
        confirm={t("vpn.remove")}
        onConfirm={() => {
          const s = removing
          if (s) remove.mutate(s.id, { onSuccess: () => toast.success(t("vpn.cs_removed")), onError: fail })
        }}
      />
    </div>
  )
}

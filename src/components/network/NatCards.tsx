import { useState } from "react"
import { Network, ShieldAlert } from "lucide-react"
import { toast } from "sonner"
import { inSubnet, isUnicastIpv4 } from "../../../shared/network"
import type { Client, DmzSettings, LanSettings, UpnpSettings } from "../../../shared/types"
import { api, useRouterMutation } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ConfirmAction } from "@/components/ConfirmAction"
import { DevicePicker } from "@/components/PortForwarding"
import { Spinner } from "@/components/spinner"
import { Row, SettingsCard } from "./parts"

const KEYS = ["network"]

export function UpnpCard({ upnp, disabled }: { upnp: UpnpSettings; disabled?: boolean }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setUpnp, KEYS)
  const on = save.isPending ? save.variables : upnp.enable
  return (
    <SettingsCard
      icon={Network}
      title="UPnP"
      extra={
        <>
          {save.isPending && <Spinner size="sm" />}
          <Switch
            checked={on}
            disabled={disabled || save.isPending}
            aria-label="UPnP"
            onCheckedChange={(v) =>
              save.mutate(v, {
                onSuccess: () => toast.success(v ? t("net.upnp_on") : t("net.upnp_off")),
                onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
              })
            }
          />
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("net.upnp_hint")}</p>
    </SettingsCard>
  )
}

/** DMZ: every unsolicited connection from the Internet goes to one device. */
export function DmzCard({ dmz, lan, clients, disabled }: { dmz: DmzSettings; lan: LanSettings | null; clients: Client[]; disabled?: boolean }) {
  const { t } = useI18n()
  const save = useRouterMutation(api.setDmz, KEYS)
  const [editing, setEditing] = useState(false)
  const [ip, setIp] = useState(dmz.ip)
  const [confirm, setConfirm] = useState<string | null>(null)
  const device = clients.find((c) => c.ip === dmz.ip)
  const value = ip.trim()
  const ipOk = isUnicastIpv4(value) && (!lan || (inSubnet(value, lan.ip, lan.mask) && value !== lan.ip))

  const apply = (u: { enable: boolean; ip?: string }) =>
    save.mutate(u, {
      onSuccess: () => {
        setEditing(false)
        toast.success(u.enable ? t("net.dmz_on", { ip: u.ip ?? dmz.ip }) : t("net.dmz_off"))
      },
      onError: (e) => toast.error(t("net.save_failed"), { description: errorText(t, e) }),
    })

  return (
    <SettingsCard
      icon={ShieldAlert}
      title="DMZ"
      extra={
        <>
          {save.isPending && <Spinner size="sm" />}
          <Switch
            checked={dmz.enable}
            disabled={disabled || save.isPending}
            aria-label="DMZ"
            onCheckedChange={(v) => {
              if (!v) return apply({ enable: false })
              if (dmz.ip) return setConfirm(dmz.ip)
              setIp("")
              setEditing(true)
            }}
          />
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("net.dmz_hint")}</p>
      {dmz.enable && !editing && (
        <div className="mt-3">
          <Row label={t("net.dmz_device")} value={device ? `${device.name} · ${dmz.ip}` : dmz.ip} copy={false} />
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                setIp(dmz.ip)
                setEditing(true)
              }}
            >
              {t("action.edit")}
            </Button>
          </div>
        </div>
      )}
      {editing && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (ipOk && !save.isPending) setConfirm(value)
          }}
        >
          <div className="flex gap-2">
            <Input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.20" className="font-mono" maxLength={15} autoComplete="off" aria-label={t("pf.internal_ip")} />
            <DevicePicker clients={clients} value={value} onPick={setIp} />
          </div>
          {value && !ipOk && <p className="text-xs text-critical-ink">{t("err.dmz_out_of_subnet")}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={!ipOk || save.isPending}>
              {t("action.save")}
            </Button>
          </div>
        </form>
      )}
      <ConfirmAction
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        destructive
        title={t("net.dmz_confirm", { name: clients.find((c) => c.ip === confirm)?.name ?? confirm ?? "" })}
        description={<p>{t("net.dmz_warn")}</p>}
        confirm={t("net.dmz_confirm_action")}
        onConfirm={() => {
          const target = confirm
          setConfirm(null)
          if (target) apply({ enable: true, ip: target })
        }}
      />
    </SettingsCard>
  )
}

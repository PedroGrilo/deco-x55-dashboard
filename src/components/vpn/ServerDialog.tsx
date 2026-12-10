import { useState } from "react"
import { toast } from "sonner"
import { VPN_TEXT_MAX, cidrProblem, rangeProblem } from "../../../shared/vpn"
import type { VpnServer, VpnServerInput, VpnType } from "../../../shared/types"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/spinner"
import { vpnTypeKey } from "./format"

const portOk = (v: string, min = 1024) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= 65535

function Row({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

function SwitchRow({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="flex-1 font-normal">
        {label}
      </Label>
    </div>
  )
}

/** Add or edit the Deco's server for one protocol; defaults are the Deco app's. */
export function ServerDialog({
  type,
  server,
  onOpenChange,
  save,
}: {
  type: VpnType
  server?: VpnServer
  onOpenChange: (open: boolean) => void
  save: (u: VpnServerInput) => Promise<unknown>
}) {
  const { t } = useI18n()
  const s = server
  const maxClients = s?.maxClients ?? 10
  const [name, setName] = useState(s?.name ?? "")
  const [access, setAccess] = useState<"home" | "internet">(s?.access ?? (type === "wireguardvpn" ? "internet" : "home"))
  const [protocol, setProtocol] = useState<"udp" | "tcp">(s?.protocol ?? "udp")
  const [port, setPort] = useState(String(s?.port ?? 1194))
  const [subnet, setSubnet] = useState(s?.subnet ?? "10.8.0.0/24")
  const [tunnelIp, setTunnelIp] = useState(s?.tunnelIp ?? "10.5.5.1/32")
  const [listenPort, setListenPort] = useState(String(s?.listenPort ?? 51820))
  const [keepAlive, setKeepAlive] = useState(String(s?.keepAlive ?? 25))
  const [allowDns, setAllowDns] = useState(s?.allowDns ?? true)
  const [clientIp, setClientIp] = useState(s?.clientIp ?? (type === "pptpvpn" ? "10.0.0.11-10.0.0.20" : "10.9.0.11-10.9.0.20"))
  const [netbios, setNetbios] = useState(s?.netbios ?? false)
  const [unencrypted, setUnencrypted] = useState(s?.unencrypted ?? false)
  const [ipsec, setIpsec] = useState(s?.ipsec ?? true)
  const [psk, setPsk] = useState("")
  const [busy, setBusy] = useState(false)

  const valid =
    name.length <= VPN_TEXT_MAX &&
    (type === "openvpn"
      ? portOk(port) && !cidrProblem(subnet)
      : type === "wireguardvpn"
        ? portOk(listenPort) && !cidrProblem(tunnelIp) && /^\d+$/.test(keepAlive) && Number(keepAlive) >= 10 && Number(keepAlive) <= 65535
        : !rangeProblem(clientIp.replace(/\s/g, ""), maxClients) && (type !== "l2tpvpn" || !ipsec || psk.length > 0 || !!s))

  function input(): VpnServerInput {
    const base = { type, name: name.trim() }
    if (type === "openvpn") return { ...base, access, protocol, port: Number(port), subnet }
    if (type === "wireguardvpn") return { ...base, access, tunnelIp, listenPort: Number(listenPort), keepAlive: Number(keepAlive), allowDns }
    if (type === "pptpvpn") return { ...base, clientIp: clientIp.replace(/\s/g, ""), netbios, unencrypted }
    return { ...base, clientIp: clientIp.replace(/\s/g, ""), ipsec, ...(psk ? { psk } : {}) }
  }

  async function submit() {
    setBusy(true)
    try {
      await save(input())
      toast.success(s ? t("vpn.server_saved") : t("vpn.server_added"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("vpn.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  const typeName = t(vpnTypeKey(type))
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{s ? t("vpn.edit_server_title", { type: typeName }) : t("vpn.add_server_title", { type: typeName })}</DialogTitle>
          <DialogDescription>{t("vpn.server_dialog_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && valid) submit()
          }}
        >
          <Row id="vs-name" label={t("common.name")}>
            <Input id="vs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={typeName} maxLength={VPN_TEXT_MAX} autoComplete="off" />
          </Row>

          {(type === "openvpn" || type === "wireguardvpn") && (
            <Row id="vs-access" label={t("vpn.access")}>
              <Select value={access} onValueChange={(v) => setAccess(v as "home" | "internet")}>
                <SelectTrigger id="vs-access" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="home">{t("vpn.access_home")}</SelectItem>
                  <SelectItem value="internet">{t("vpn.access_internet")}</SelectItem>
                </SelectContent>
              </Select>
            </Row>
          )}

          {type === "openvpn" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Row id="vs-proto" label={t("vpn.protocol")}>
                  <Select value={protocol} onValueChange={(v) => setProtocol(v as "udp" | "tcp")}>
                    <SelectTrigger id="vs-proto" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="udp">UDP</SelectItem>
                      <SelectItem value="tcp">TCP</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row id="vs-port" label={t("vpn.port")}>
                  <Input id="vs-port" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} aria-invalid={!portOk(port)} />
                </Row>
              </div>
              <Row id="vs-subnet" label={t("vpn.subnet")}>
                <Input id="vs-subnet" value={subnet} onChange={(e) => setSubnet(e.target.value.trim())} aria-invalid={cidrProblem(subnet)} className="font-mono" />
                <p className="text-xs text-muted-foreground">{t("vpn.subnet_hint")}</p>
              </Row>
            </>
          )}

          {type === "wireguardvpn" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Row id="vs-tunnel" label={t("vpn.tunnel_ip")}>
                  <Input id="vs-tunnel" value={tunnelIp} onChange={(e) => setTunnelIp(e.target.value.trim())} aria-invalid={cidrProblem(tunnelIp)} className="font-mono" />
                </Row>
                <Row id="vs-lport" label={t("vpn.listen_port")}>
                  <Input id="vs-lport" inputMode="numeric" value={listenPort} onChange={(e) => setListenPort(e.target.value)} aria-invalid={!portOk(listenPort)} />
                </Row>
              </div>
              <Row id="vs-ka" label={t("vpn.keep_alive")}>
                <Input id="vs-ka" inputMode="numeric" value={keepAlive} onChange={(e) => setKeepAlive(e.target.value)} className="w-32" />
              </Row>
              <SwitchRow id="vs-dns" label={t("vpn.allow_dns")} checked={allowDns} onChange={setAllowDns} />
            </>
          )}

          {(type === "pptpvpn" || type === "l2tpvpn") && (
            <Row id="vs-range" label={t("vpn.client_ip")}>
              <Input id="vs-range" value={clientIp} onChange={(e) => setClientIp(e.target.value)} aria-invalid={rangeProblem(clientIp.replace(/\s/g, ""), maxClients)} className="font-mono" />
              <p className="text-xs text-muted-foreground">{t("vpn.client_ip_hint", { n: maxClients })}</p>
            </Row>
          )}

          {type === "pptpvpn" && (
            <>
              <SwitchRow id="vs-netbios" label={t("vpn.netbios")} checked={netbios} onChange={setNetbios} />
              <SwitchRow id="vs-unenc" label={t("vpn.unencrypted")} checked={unencrypted} onChange={setUnencrypted} />
            </>
          )}

          {type === "l2tpvpn" && (
            <>
              <SwitchRow id="vs-ipsec" label={t("vpn.ipsec")} checked={ipsec} onChange={setIpsec} />
              {ipsec && (
                <Row id="vs-psk" label={t("vpn.psk")}>
                  <Input id="vs-psk" type="password" value={psk} onChange={(e) => setPsk(e.target.value)} maxLength={VPN_TEXT_MAX} autoComplete="new-password" placeholder={s ? t("vpn.secret_keep") : undefined} />
                </Row>
              )}
            </>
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

import { useRef, useState } from "react"
import { Upload } from "lucide-react"
import { toast } from "sonner"
import { OVPN_MAX_BYTES, VPN_TEXT_MAX, VPN_TYPES, parseWgConf } from "../../../shared/vpn"
import type { VpnClientServer, VpnClientServerInput, VpnType } from "../../../shared/types"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Spinner } from "@/components/spinner"
import { vpnTypeKey } from "./format"

type Enc = "auto" | "max" | "none"

/** A VPN the Deco connects out to. Secrets are never shown back: empty means keep. */
export function ClientServerDialog({
  server,
  onOpenChange,
  save,
}: {
  server?: VpnClientServer
  onOpenChange: (open: boolean) => void
  save: (u: VpnClientServerInput) => Promise<unknown>
}) {
  const { t } = useI18n()
  const editing = !!server
  const [type, setType] = useState<VpnType>(server?.type ?? "wireguardvpn")
  const [name, setName] = useState(server?.name ?? "")
  const [address, setAddress] = useState(server?.address ?? "")
  const [username, setUsername] = useState(server?.username ?? "")
  const [password, setPassword] = useState("")
  const [encryption, setEncryption] = useState<Enc>((server?.encryption as Enc) ?? "auto")
  const [psk, setPsk] = useState("")
  const [ovpn, setOvpn] = useState<{ name: string; text: string } | null>(null)
  const [ovpnBig, setOvpnBig] = useState(false)
  const [wgConf, setWgConf] = useState("")
  const [busy, setBusy] = useState(false)
  const ovpnInput = useRef<HTMLInputElement>(null)
  const wgInput = useRef<HTMLInputElement>(null)

  const login = type === "pptpvpn" || type === "l2tpvpn"
  const wgBad = wgConf.trim() !== "" && !parseWgConf(wgConf)
  const valid =
    name.length <= VPN_TEXT_MAX &&
    (login
      ? address.trim() !== "" && username !== "" && (editing || password !== "")
      : type === "openvpn"
        ? editing || !!ovpn
        : !wgBad && (editing || wgConf.trim() !== ""))

  async function readFile(file: File | undefined, max: number) {
    if (!file) return null
    if (file.size > max) return "big" as const
    return { name: file.name, text: await file.text() }
  }

  function input(): VpnClientServerInput {
    const base = { type, name: name.trim() }
    if (login) {
      return {
        ...base,
        address: address.trim(),
        username,
        ...(password ? { password } : {}),
        ...(type === "pptpvpn" ? { encryption } : psk ? { psk } : {}),
      }
    }
    if (type === "openvpn") return { ...base, ...(ovpn ? { ovpn: ovpn.text, filename: ovpn.name } : {}), ...(username ? { username } : {}), ...(password ? { password } : {}) }
    return { ...base, ...(wgConf.trim() ? { wgConf } : {}) }
  }

  async function submit() {
    setBusy(true)
    try {
      await save(input())
      toast.success(t("vpn.cs_saved"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("vpn.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{server ? t("vpn.cs_edit_title", { name: server.name }) : t("vpn.cs_add_title")}</DialogTitle>
          <DialogDescription>{t("vpn.cs_hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && valid) submit()
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cs-type">{t("vpn.protocol")}</Label>
              <Select value={type} onValueChange={(v) => setType(v as VpnType)} disabled={editing}>
                <SelectTrigger id="cs-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VPN_TYPES.map((v) => (
                    <SelectItem key={v} value={v}>
                      {t(vpnTypeKey(v))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cs-name">{t("common.name")}</Label>
              <Input id="cs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t(vpnTypeKey(type))} maxLength={VPN_TEXT_MAX} autoComplete="off" />
            </div>
          </div>

          {login && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cs-addr">{t("vpn.server_address")}</Label>
                <Input id="cs-addr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="vpn.example.com" maxLength={253} autoComplete="off" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cs-user">{t("vpn.username")}</Label>
                  <Input id="cs-user" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={VPN_TEXT_MAX} autoComplete="off" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cs-pass">{t("common.password")}</Label>
                  <Input id="cs-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={VPN_TEXT_MAX} autoComplete="new-password" placeholder={editing ? t("vpn.secret_keep") : undefined} />
                </div>
              </div>
              {type === "pptpvpn" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="cs-enc">{t("vpn.encryption")}</Label>
                  <Select value={encryption} onValueChange={(v) => setEncryption(v as Enc)}>
                    <SelectTrigger id="cs-enc" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">{t("vpn.enc_auto")}</SelectItem>
                      <SelectItem value="max">{t("vpn.enc_max")}</SelectItem>
                      <SelectItem value="none">{t("vpn.enc_none")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="cs-psk">
                    {t("vpn.psk")} <span className="font-normal text-muted-foreground">({t("vpn.optional")})</span>
                  </Label>
                  <Input id="cs-psk" type="password" value={psk} onChange={(e) => setPsk(e.target.value)} maxLength={32} autoComplete="new-password" placeholder={editing ? t("vpn.secret_keep") : undefined} />
                </div>
              )}
            </>
          )}

          {type === "openvpn" && (
            <>
              <div className="space-y-1.5">
                <Label>{t("vpn.ovpn_file")}</Label>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => ovpnInput.current?.click()}>
                    <Upload className="size-3.5" /> {t("vpn.ovpn_choose")}
                  </Button>
                  <span className="min-w-0 truncate text-sm text-muted-foreground">{ovpn?.name}</span>
                </div>
                <input
                  ref={ovpnInput}
                  type="file"
                  accept=".ovpn,.conf,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const f = await readFile(e.target.files?.[0], OVPN_MAX_BYTES)
                    e.target.value = ""
                    setOvpnBig(f === "big")
                    if (f && f !== "big") setOvpn(f)
                  }}
                />
                {ovpnBig && <p className="text-xs text-critical-ink">{t("vpn.ovpn_too_big")}</p>}
                {editing && !ovpn && server?.filename && <p className="text-xs text-muted-foreground">{t("vpn.ovpn_keep", { file: server.filename })}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cs-ouser">
                    {t("vpn.username")} <span className="font-normal text-muted-foreground">({t("vpn.optional")})</span>
                  </Label>
                  <Input id="cs-ouser" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={VPN_TEXT_MAX} autoComplete="off" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cs-opass">
                    {t("common.password")} <span className="font-normal text-muted-foreground">({t("vpn.optional")})</span>
                  </Label>
                  <Input id="cs-opass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={VPN_TEXT_MAX} autoComplete="new-password" />
                </div>
              </div>
            </>
          )}

          {type === "wireguardvpn" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="cs-wg">{t("vpn.wg_conf")}</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => wgInput.current?.click()}>
                  <Upload className="size-3.5" /> {t("vpn.wg_load")}
                </Button>
              </div>
              <Textarea
                id="cs-wg"
                value={wgConf}
                onChange={(e) => setWgConf(e.target.value)}
                rows={8}
                spellCheck={false}
                className="font-mono text-xs"
                placeholder={"[Interface]\nPrivateKey = …\nAddress = 10.0.0.2/32\n\n[Peer]\nPublicKey = …\nEndpoint = vpn.example.com:51820"}
                aria-invalid={wgBad}
              />
              <input
                ref={wgInput}
                type="file"
                accept=".conf,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const f = await readFile(e.target.files?.[0], 8192)
                  e.target.value = ""
                  if (f && f !== "big") setWgConf(f.text)
                }}
              />
              <p className={wgBad ? "text-xs text-critical-ink" : "text-xs text-muted-foreground"}>{wgBad ? t("vpn.wg_conf_bad") : editing ? t("vpn.wg_keep") : t("vpn.wg_conf_hint")}</p>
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

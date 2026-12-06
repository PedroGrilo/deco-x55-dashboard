import { useId, useState } from "react"
import { toast } from "sonner"
import type { Client } from "../../shared/types"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/spinner"

const MAC = /^[0-9A-F]{2}([-:][0-9A-F]{2}){5}$/i
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** set when editing an existing reservation or reserving for a known client: the MAC is fixed */
  mac?: string
  /** client name shown in the title */
  name?: string
  ip?: string
  /** editing an existing reservation (changes its IP) instead of adding one */
  editing?: boolean
  /** suggestions for the MAC field when adding freely */
  clients?: Client[]
  save: (mac: string, ip: string) => Promise<unknown>
}

/** Add a DHCP reservation, or change the IP of an existing one. */
export function ReservationDialog({ open, onOpenChange, mac: fixedMac, name, ip: initialIp, editing, clients, save }: Props) {
  const { t } = useI18n()
  const listId = useId()
  const [mac, setMac] = useState(fixedMac ?? "")
  const [ip, setIp] = useState(initialIp ?? "")
  const [busy, setBusy] = useState(false)
  const macOk = MAC.test(mac.trim())
  const ipOk = IPV4.test(ip.trim())

  async function submit() {
    setBusy(true)
    try {
      await save(mac.trim().toUpperCase().replace(/:/g, "-"), ip.trim())
      toast.success(editing ? t("reserve.changed") : t("reserve.added"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("reserve.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? t("reserve.edit_title") : name ? t("reserve.title_for", { name }) : t("reserve.title")}</DialogTitle>
          <DialogDescription>{t("reserve.hint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && macOk && ipOk) submit()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="rsv-mac">{t("common.mac_address")}</Label>
            <Input
              id="rsv-mac"
              value={mac}
              onChange={(e) => setMac(e.target.value)}
              disabled={!!fixedMac}
              placeholder="AA-BB-CC-DD-EE-FF"
              className="font-mono"
              list={fixedMac ? undefined : listId}
              autoComplete="off"
              maxLength={17}
            />
            {!fixedMac && clients && (
              <datalist id={listId}>
                {clients.map((c) => (
                  <option key={c.mac} value={c.mac}>
                    {c.name}
                  </option>
                ))}
              </datalist>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="rsv-ip">{t("common.ip_address")}</Label>
            <Input id="rsv-ip" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.50" className="font-mono" autoComplete="off" maxLength={15} />
            {ip.trim() && !ipOk && <p className="text-xs text-critical-ink">{t("reserve.bad_ip")}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={busy || !macOk || !ipOk}>
              {busy && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

import { useMemo } from "react"
import { Download } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { qrPath } from "@/lib/qr"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const escape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1")

/**
 * The text phones understand as "join this Wi-Fi" (the format Android and iOS cameras read).
 * `security` is the router's own mode name: only "none" and WPA3-only change what is written.
 */
export function wifiQrText(n: { ssid: string; password: string; hidden?: boolean; security?: string }): string {
  const open = n.security === "none" || !n.password
  // WPA3-only networks need "SAE" on Android; everything else that has a password joins as "WPA".
  const type = open ? "nopass" : n.security === "wpa3" ? "SAE" : "WPA"
  return `WIFI:T:${type};S:${escape(n.ssid)};${open ? "" : `P:${escape(n.password)};`}${n.hidden ? "H:true;" : ""};`
}

const svgMarkup = (size: number, d: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 12}" height="${size * 12}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`

/** A QR code that joins the network when a phone's camera reads it. */
export function WifiQrDialog({
  open,
  onOpenChange,
  ssid,
  password,
  hidden,
  security,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  ssid: string
  password: string
  hidden?: boolean
  security?: string
}) {
  const { t } = useI18n()
  const { size, d } = useMemo(() => qrPath(wifiQrText({ ssid, password, hidden, security })), [ssid, password, hidden, security])

  function download() {
    const url = URL.createObjectURL(new Blob([svgMarkup(size, d)], { type: "image/svg+xml" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `wifi-${ssid.replace(/[^\w-]+/g, "_") || "qr"}.svg`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("wifi.qr_title", { ssid })}</DialogTitle>
          <DialogDescription>{t("wifi.qr_hint")}</DialogDescription>
        </DialogHeader>
        {/* Always dark on white, whatever the theme: that is what cameras read best. */}
        <div className="mx-auto w-full max-w-64 overflow-hidden rounded-xl border bg-white">
          <svg viewBox={`0 0 ${size} ${size}`} className="block w-full" shapeRendering="crispEdges" role="img" aria-label={t("wifi.qr_title", { ssid })}>
            <path d={d} fill="#000" />
          </svg>
        </div>
        <div className="space-y-1 text-center">
          <div className="truncate text-sm font-medium">{ssid}</div>
          <div className="font-mono text-xs break-all text-muted-foreground">{password || t("wifi.qr_open")}</div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={download}>
            <Download className="size-3.5" /> {t("wifi.qr_download")}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t("wifi.qr_done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

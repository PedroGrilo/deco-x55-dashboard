import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { Download } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { qrPath } from "@/lib/qr"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { downloadText } from "./format"

/** A WireGuard peer's .conf as a QR code, which the WireGuard app imports ("+" → scan from QR code). */
export function PeerQrDialog({ accountId, name, onOpenChange }: { accountId: string; name: string; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  // The file holds the peer's private key: fetched only while the dialog is open, never kept.
  const conf = useQuery({
    queryKey: ["vpn-peer-conf", accountId],
    queryFn: () => api.vpnConfig({ type: "wireguardvpn", accountId }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const qr = useMemo(() => (conf.data ? qrPath(conf.data.text) : null), [conf.data])

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("vpn.qr_title", { name })}</DialogTitle>
          <DialogDescription>{t("vpn.qr_hint")}</DialogDescription>
        </DialogHeader>
        {conf.error ? (
          <p className="py-6 text-center text-sm text-critical-ink">{errorText(t, conf.error)}</p>
        ) : !qr ? (
          <Skeleton className="mx-auto aspect-square w-full max-w-64 rounded-xl" />
        ) : (
          // Always dark on white, whatever the theme: that is what cameras read best.
          <div className="mx-auto w-full max-w-64 overflow-hidden rounded-xl border bg-white">
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="block w-full" shapeRendering="crispEdges" role="img" aria-label={t("vpn.qr_title", { name })}>
              <path d={qr.d} fill="#000" />
            </svg>
          </div>
        )}
        <p className="text-center text-xs text-muted-foreground">{t("vpn.qr_private")}</p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={!conf.data}
            onClick={() => {
              if (!conf.data) return
              downloadText(conf.data.filename, conf.data.text)
              toast.success(t("vpn.downloaded", { file: conf.data.filename }))
            }}
          >
            <Download className="size-3.5" /> {t("vpn.download_conf")}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t("wifi.qr_done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

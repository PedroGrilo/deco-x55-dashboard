import { useState } from "react"
import { RotateCcw } from "lucide-react"
import { toast } from "sonner"
import type { LabelUpdate } from "../../shared/types"
import { useSession } from "@/lib/api"
import { errorText, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Spinner } from "@/components/spinner"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** name shown now (custom or the router's) */
  name: string
  /** the router's own name, when a custom one is set */
  routerName?: string
  note?: string
  save: (u: LabelUpdate) => Promise<unknown>
  /** offer writing the name on the Deco itself (clients only) */
  router?: { online: boolean; rename: (name: string) => Promise<unknown> }
}

/** The Deco app shows client names of up to 32 characters. */
const ROUTER_MAX = 32

/** Custom name and note for a client or a Deco. Kept by the dashboard, and optionally written to the router. */
export function LabelDialog({ open, onOpenChange, name, routerName, note, save, router }: Props) {
  const { t } = useI18n()
  const { data: session } = useSession()
  const original = routerName ?? name
  const [value, setValue] = useState(name)
  const [text, setText] = useState(note ?? "")
  const [busy, setBusy] = useState(false)
  const [onRouter, setOnRouter] = useState(false)
  const writeRouter = onRouter && !!router?.online
  const tooLong = [...value.trim()].length > (writeRouter ? ROUTER_MAX : 64) || text.length > 500

  async function submit() {
    const trimmed = value.trim()
    const toRouter = writeRouter && !!trimmed && trimmed !== original
    const u: LabelUpdate = {
      // Once the router has the name, a dashboard-side copy would only hide later changes made in the app.
      name: toRouter || !trimmed || trimmed === original ? null : trimmed,
      note: text.trim() || null,
    }
    setBusy(true)
    try {
      if (toRouter) await router!.rename(trimmed)
      await save(u)
      toast.success(t("label.saved"))
      onOpenChange(false)
    } catch (err) {
      toast.error(t("label.failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("label.title")}</DialogTitle>
          <DialogDescription>
            {router ? t("label.hint_router") : t("label.hint")}
            {session?.storage === "memory" && <span className="mt-1 block text-warning-ink">{t("label.memory_only")}</span>}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && !tooLong) submit()
          }}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="label-name">{t("common.name")}</Label>
              {value.trim() !== original && (
                <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setValue(original)}>
                  <RotateCcw className="size-3" /> {t("label.reset")}
                </button>
              )}
            </div>
            <Input id="label-name" value={value} onChange={(e) => setValue(e.target.value)} placeholder={original} maxLength={64} autoComplete="off" />
            <p className="text-xs text-muted-foreground">{t("label.router_name", { name: original })}</p>
          </div>
          {router && (
            <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/40 p-3">
              <div className="space-y-0.5">
                <Label htmlFor="label-router">{t("label.on_router")}</Label>
                <p className="text-xs text-muted-foreground">{router.online ? t("label.on_router_hint", { max: ROUTER_MAX }) : t("label.on_router_offline")}</p>
              </div>
              <Switch id="label-router" checked={writeRouter} onCheckedChange={setOnRouter} disabled={!router.online} />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="label-note">{t("label.note")}</Label>
            <Textarea id="label-note" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("label.note_placeholder")} maxLength={500} className="min-h-24" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" disabled={busy || tooLong}>
              {busy && <Spinner size="sm" />} {t("action.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

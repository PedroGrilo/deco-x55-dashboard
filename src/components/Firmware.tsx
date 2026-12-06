import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowUpCircle, CheckCircle2, CircleAlert, Download, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import type { DecoNode } from "../../shared/types"
import { api, useFirmwareJob } from "@/lib/api"
import { formatClock } from "@/lib/format"
import { errorText, isKey, useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ConfirmAction } from "@/components/ConfirmAction"
import { Spinner } from "@/components/spinner"

/** Asks the router to look for new firmware (it checks with TP-Link's servers). */
export function FirmwareCheckButton() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  async function check() {
    setBusy(true)
    try {
      const { nodes } = await api.firmwareCheck()
      const n = nodes.filter((x) => x.needUpgrade).length
      if (n) toast.success(t("firmware.found", { n }))
      else toast.success(t("firmware.up_to_date"))
      await qc.invalidateQueries({ queryKey: ["overview"] })
    } catch (err) {
      toast.error(t("firmware.check_failed"), { description: errorText(t, err) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" size="sm" onClick={check} disabled={busy}>
      {busy ? <Spinner size="sm" /> : <RefreshCw className="size-4" />} {t("firmware.check")}
    </Button>
  )
}

/** Shows an available update with an "install" action, and follows the update while it runs. */
export function FirmwarePanel({ nodes }: { nodes: DecoNode[] }) {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const { data: job } = useFirmwareJob()
  const [confirm, setConfirm] = useState(false)
  const [starting, setStarting] = useState(false)
  const pending = nodes.filter((n) => n.newVersion !== undefined)
  const phase = job?.phase ?? "idle"
  const lastPhase = useRef(phase)

  useEffect(() => {
    if (lastPhase.current !== phase && (phase === "done" || phase === "error")) qc.invalidateQueries({ queryKey: ["overview"] })
    lastPhase.current = phase
  }, [phase, qc])

  async function start() {
    setStarting(true)
    try {
      await api.firmwareUpgrade()
      await qc.invalidateQueries({ queryKey: ["firmware"] })
    } catch (err) {
      toast.error(t("firmware.failed"), { description: errorText(t, err) })
    } finally {
      setStarting(false)
    }
  }

  if (phase === "downloading" || phase === "upgrading") {
    return (
      <Card className="mb-4 border-brand/40">
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Spinner size="sm" />
            {phase === "downloading" ? t("firmware.downloading", { n: job?.progress ?? 0 }) : t("firmware.installing")}
          </div>
          <Progress value={phase === "downloading" ? (job?.progress ?? 0) : 100} />
          <p className="text-xs text-muted-foreground">
            {phase === "upgrading" && job?.readyAt ? t("firmware.back_at", { time: formatClock(job.readyAt, locale, false) }) : t("firmware.keep_power")}
          </p>
        </CardContent>
      </Card>
    )
  }

  const errKey = job?.error ? `err.${job.error}` : ""
  const errorKey = isKey(errKey) ? errKey : undefined
  const outcome =
    phase === "done" ? (
      <div className="mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm">
        <CheckCircle2 className="size-4 text-success-ink" /> {t("firmware.done")}
      </div>
    ) : phase === "error" ? (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-critical-ink/40 px-4 py-3 text-sm text-critical-ink">
        <CircleAlert className="size-4" /> {t("firmware.failed")}
        {errorKey && <span className="text-muted-foreground">· {t(errorKey)}</span>}
      </div>
    ) : null

  if (!pending.length) return outcome

  const versions = [...new Set(pending.map((n) => n.newVersion).filter(Boolean))]
  return (
    <>
      {outcome}
      <Card className="mb-4 border-brand/40 bg-brand/5">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <ArrowUpCircle className="size-5 shrink-0 text-brand" />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{t("firmware.available", { n: pending.length })}</div>
            <div className="truncate text-xs text-muted-foreground">
              {pending.map((n) => n.name).join(", ")}
              {versions.length > 0 && <span className="font-mono"> · {versions.join(", ")}</span>}
            </div>
          </div>
          <Button size="sm" onClick={() => setConfirm(true)} disabled={starting}>
            {starting ? <Spinner size="sm" /> : <Download className="size-4" />} {t("firmware.install")}
          </Button>
        </CardContent>
      </Card>
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title={t("firmware.confirm", { n: pending.length })}
        description={
          <>
            <p>{t("firmware.warn")}</p>
            <p>{t("firmware.warn_power")}</p>
          </>
        }
        confirm={t("firmware.install")}
        onConfirm={start}
      />
    </>
  )
}

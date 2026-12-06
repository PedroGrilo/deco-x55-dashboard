import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { ApiError, useNetwork } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CopyButton } from "@/components/copy-button"

export function SettingsCard({ icon: Icon, title, extra, children, className }: { icon: LucideIcon; title: string; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={`gap-3 ${className ?? ""}`}>
      <CardHeader className="flex flex-row items-center gap-2">
        <Icon className="size-4 text-muted-foreground" />
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {extra && <div className="ml-auto flex items-center gap-2">{extra}</div>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function Row({ label, value, mono = true, copy = mono }: { label: string; value?: ReactNode; mono?: boolean; copy?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 border-b text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1">
        <span className={`truncate ${mono ? "font-mono text-xs" : ""}`}>{value || "—"}</span>
        {copy && typeof value === "string" && value && (
          <CopyButton value={value} size="sm" className="size-6 text-muted-foreground hover:text-foreground" aria-label={t("action.copy")} />
        )}
      </span>
    </div>
  )
}

/** Text input with a label and an inline error or hint. */
export function Field({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  mono = true,
  ...rest
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string | false | null
  hint?: ReactNode
  mono?: boolean
} & Omit<React.ComponentProps<typeof Input>, "id" | "value" | "onChange">) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={mono ? "font-mono" : undefined} autoComplete="off" spellCheck={false} aria-invalid={!!error || undefined} {...rest} />
      {error ? <p className="text-xs text-critical-ink">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

/** The network settings, plus whether the dashboard still needs the TP-Link account to read them. */
export function useNetworkSettings() {
  const q = useNetwork()
  const accountError = q.error instanceof ApiError && (q.error.key === "tmp_auth_failed" || q.error.key === "tmp_account_required")
  return { ...q, needsAccount: q.data?.status === "needs_account" || accountError, accountError }
}

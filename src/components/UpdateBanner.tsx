import { useState } from "react"
import { ArrowUpRight, Sparkles, X } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { UPDATE_URL } from "@/lib/links"
import { useI18n } from "@/lib/i18n"

const KEY = "deco.update.dismissed"

/** Shown when the server found a newer release on GitHub; hidden per version once dismissed. */
export function UpdateBanner() {
  const { t } = useI18n()
  // Same query as useSession, polled so a tab left open still learns about a new release.
  const { data } = useQuery({ queryKey: ["session"], queryFn: api.session, staleTime: 30_000, refetchInterval: 10 * 60_000 })
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(KEY))
  const update = data?.update
  if (!update || dismissed === update.version) return null

  function dismiss() {
    localStorage.setItem(KEY, update!.version)
    setDismissed(update!.version)
  }

  return (
    <div className="flex items-center gap-3 border-b bg-brand/10 px-4 py-2 text-xs sm:text-sm">
      <Sparkles className="size-4 shrink-0 text-brand" />
      <span className="min-w-0 flex-1 text-foreground/90">
        {t("update.banner", { version: update.version, current: data?.version ?? "?" })}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        <a href={update.url} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 font-medium text-brand underline-offset-4 hover:underline">
          {t("update.notes")}
          <ArrowUpRight className="size-3.5" />
        </a>
        <a href={UPDATE_URL} target="_blank" rel="noopener" className="hidden text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:inline">
          {t("update.how")}
        </a>
        <button type="button" onClick={dismiss} aria-label={t("update.dismiss")} className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="size-4" />
        </button>
      </span>
    </div>
  )
}

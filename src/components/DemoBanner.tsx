import { ArrowUpRight } from "lucide-react"
import { INSTALL_URL, REPO_URL } from "@/lib/links"
import { useI18n } from "@/lib/i18n"

/** Only in the static demo build: says what this is and where to get it. */
export function DemoBanner() {
  const { t } = useI18n()
  if (!import.meta.env.VITE_STATIC_DEMO) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-brand/10 px-4 py-2 text-center text-xs sm:text-sm">
      <span className="text-foreground/90">{t("demo.banner")}</span>
      <span className="flex items-center gap-3">
        <a href={INSTALL_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 font-medium text-brand underline-offset-4 hover:underline">
          {t("demo.install")}
          <ArrowUpRight className="size-3.5" />
        </a>
        <a href={REPO_URL} target="_blank" rel="noopener" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          GitHub
        </a>
      </span>
    </div>
  )
}

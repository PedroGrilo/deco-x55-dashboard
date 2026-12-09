import { Fragment, useEffect, useState, type ReactNode } from "react"
import { Sparkles } from "lucide-react"
import { RELEASES, releasesBetween, type Release } from "@/lib/changelog"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const KEY = "deco.version.seen"
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? ""

/** `**bold**` and `code` in changelog lines. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded bg-muted px-1 font-mono text-[0.85em]">{part.slice(1, -1)}</code>
    return <Fragment key={i}>{part}</Fragment>
  })
}

/**
 * Lists what changed once after the dashboard was updated. The last version seen is kept in the browser;
 * with none yet (first visit, or an update from before this existed) only the current version's notes show.
 * `open`/`onOpenChange` let the sidebar bring it back.
 */
export function WhatsNew({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useI18n()
  const [releases, setReleases] = useState<Release[]>([])

  useEffect(() => {
    if (!APP_VERSION || import.meta.env.VITE_STATIC_DEMO) return
    const seen = localStorage.getItem(KEY)
    if (seen === APP_VERSION) return
    const list = releasesBetween(seen, APP_VERSION)
    if (list.length) {
      setReleases(list)
      onOpenChange(true)
    } else {
      localStorage.setItem(KEY, APP_VERSION)
    }
  }, [onOpenChange])

  // Opened from the sidebar: show this version's notes.
  const shown = releases.length ? releases : RELEASES.filter((r) => r.version === APP_VERSION)

  function change(next: boolean) {
    if (!next) {
      localStorage.setItem(KEY, APP_VERSION)
      setReleases([])
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-brand" />
            {t("whatsnew.title")}
          </DialogTitle>
          <DialogDescription>{t("whatsnew.subtitle", { version: APP_VERSION })}</DialogDescription>
        </DialogHeader>
        {shown.length ? (
          <div className="space-y-5">
            {shown.map((r) => (
              <section key={r.version}>
                {shown.length > 1 && (
                  <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">
                    v{r.version}
                    {r.date && <span className="text-xs font-normal text-muted-foreground">{r.date}</span>}
                  </h3>
                )}
                <ul className="space-y-2 text-sm text-muted-foreground">
                  {r.changes.map((c, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand/70" />
                      <span>{inline(c)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("whatsnew.none")}</p>
        )}
        <DialogFooter>
          <Button onClick={() => change(false)}>{t("whatsnew.ok")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { ApiError } from "./api"
import { en, pt, type TKey } from "./locales"

export type Lang = "pt" | "en"
export type TParams = Record<string, string | number | undefined>
export type TFn = (key: TKey, params?: TParams) => string

const dicts: Record<Lang, Record<TKey, string>> = { pt, en }
const locales: Record<Lang, string> = { pt: "pt-PT", en: "en-GB" }

export const isKey = (k: string): k is TKey => Object.prototype.hasOwnProperty.call(pt, k)

function detect(): Lang {
  try {
    const saved = localStorage.getItem("lang")
    if (saved === "pt" || saved === "en") return saved
  } catch {
    /* storage blocked */
  }
  return /^pt/i.test(navigator.language) ? "pt" : "en"
}

interface I18n {
  lang: Lang
  /** BCP 47 tag for Intl formatters */
  locale: string
  setLang: (l: Lang) => void
  t: TFn
}

const Ctx = createContext<I18n>({ lang: "pt", locale: locales.pt, setLang: () => {}, t: (k) => pt[k] })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detect)

  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-PT" : "en"
  }, [lang])

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem("lang", l)
    } catch {
      /* storage blocked */
    }
  }, [])

  const value = useMemo<I18n>(() => {
    const dict = dicts[lang]
    const t: TFn = (key, params) => {
      const s = dict[key] ?? pt[key] ?? key
      return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? "")) : s
    }
    return { lang, locale: locales[lang], setLang, t }
  }, [lang, setLang])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useI18n = () => useContext(Ctx)

/** Human message for anything thrown by the API layer, in the current language. */
export function errorText(t: TFn, err: unknown): string {
  if (err instanceof ApiError && err.key) {
    if (err.key === "wrong_password" && err.params?.left !== undefined) return t("err.wrong_password_left", err.params)
    const k = `err.${err.key}`
    if (isKey(k)) return t(k, err.params)
  }
  return err instanceof Error ? err.message : String(err)
}

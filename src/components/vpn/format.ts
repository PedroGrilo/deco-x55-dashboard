import type { VpnType } from "../../../shared/types"
import type { TKey } from "@/lib/locales"

export const vpnTypeKey = (type: VpnType): TKey => `vpn.type.${type}` as const

/** Saves text as a file in the browser's downloads. */
export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

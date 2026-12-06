// Base64 text as the Deco stores names and credentials.

/** Decodes a base64 field; some firmwares return plain text, so only clean round-trips are decoded. */
export const b64 = (s: unknown): string => {
  if (typeof s !== "string" || !s) return ""
  try {
    const decoded = Buffer.from(s, "base64").toString("utf8")
    return Buffer.from(decoded, "utf8").toString("base64").replace(/=+$/, "") === s.replace(/=+$/, "") ? decoded : s
  } catch {
    return s
  }
}

export const toB64 = (s: string) => Buffer.from(s, "utf8").toString("base64")

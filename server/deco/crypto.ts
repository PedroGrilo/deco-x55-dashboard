import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto"

/**
 * Crypto primitives used by the TP-Link Deco local web API.
 *
 * - Payloads are AES-128-CBC encrypted (PKCS7) and base64 encoded.
 * - The AES key/IV and a hash of the password are signed with an RSA key
 *   (PKCS#1 v1.5, split into blocks of keySize-11 bytes, hex concatenated).
 *
 * RSA is implemented with BigInt on purpose: the router uses 512-bit keys,
 * which modern OpenSSL builds may refuse to load.
 */

export interface RsaKey {
  n: bigint
  e: bigint
}

export function parseRsaKey([nHex, eHex]: [string, string]): RsaKey {
  return { n: BigInt("0x" + nHex), e: BigInt("0x" + eHex) }
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n
  base %= mod
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % mod
    exp >>= 1n
    base = (base * base) % mod
  }
  return result
}

function keyBytes(n: bigint): number {
  return Math.ceil(n.toString(16).length / 2)
}

function pkcs1v15Block(message: Buffer, k: number): Buffer {
  const psLen = k - message.length - 3
  if (psLen < 8) throw new Error("RSA message too long")
  const ps = Buffer.alloc(psLen)
  for (let i = 0; i < psLen; i++) {
    let b = 0
    while (b === 0) b = randomBytes(1)[0]
    ps[i] = b
  }
  return Buffer.concat([Buffer.from([0x00, 0x02]), ps, Buffer.from([0x00]), message])
}

/** RSA PKCS#1 v1.5 encrypt, chunked like the Deco web UI does. Returns hex. */
export function rsaEncrypt(key: RsaKey, plaintext: string): string {
  const k = keyBytes(key.n)
  const chunkSize = k - 11
  const data = Buffer.from(plaintext, "utf8")
  let out = ""
  for (let i = 0; i < data.length; i += chunkSize) {
    const block = pkcs1v15Block(data.subarray(i, i + chunkSize), k)
    const m = BigInt("0x" + block.toString("hex"))
    const c = modPow(m, key.e, key.n)
    out += c.toString(16).padStart(k * 2, "0")
  }
  return out
}

/** The Deco web UI uses 16 random decimal digits for both key and IV. */
export function randomDigits(len = 16): string {
  let s = ""
  for (let i = 0; i < len; i++) s += randomInt(0, 10).toString()
  return s
}

export function aesEncrypt(key: string, iv: string, plaintext: string): string {
  const cipher = createCipheriv("aes-128-cbc", Buffer.from(key), Buffer.from(iv))
  return Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]).toString("base64")
}

export function aesDecrypt(key: string, iv: string, b64: string): string {
  const decipher = createDecipheriv("aes-128-cbc", Buffer.from(key), Buffer.from(iv))
  return Buffer.concat([decipher.update(Buffer.from(b64, "base64")), decipher.final()]).toString("utf8")
}

export function md5Hex(s: string): string {
  return createHash("md5").update(s).digest("hex")
}

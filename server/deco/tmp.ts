/**
 * Local TMP-over-SSH transport for TP-Link Deco.
 *
 * This is the "no-cloud" rich path the Deco app uses for the features the local
 * web/luci API (443) cannot do (block/rename clients, DHCP reservations, port
 * forwarding, parental controls). The app reaches a `tmpServer` on the router at
 * 127.0.0.1:20002 by tunnelling over the router's Dropbear SSH on :20001.
 *
 * Credential (reverse-engineered + verified against a real X55, 2026-12):
 *   username = SHA1_hex(TP-Link account e-mail)   // mesh j0.e0() = aj.a.t(cloudUserName)
 *   password = TP-Link account password, verbatim  // a0.d0() = accountContext.getPassword()
 * So it is derivable for any user from their TP-Link account alone — no cloud
 * round-trip, no per-device provisioning. The previous raw-email attempt failed
 * only because it skipped the SHA1 step (the base class returns the raw e-mail;
 * the mesh subclass hashes it).
 *
 * Protocol ground truth (classes h0/uk.b/u/transaction.a in the app):
 *   - TMP 3-way handshake: client SYN(type1) -> server ACK(type2) -> client ACK(type2).
 *   - TMP DATA (type5): 16-byte header
 *       [0]=1 proto [1]=1 ver [2]=5 type [3]=0 | [4..5]=payloadLen(BE16)
 *       [6]=compressFlag [7]=0 | [8..11]=seq(BE32) | [12..15]=CRC32(whole pkt,
 *       computed with magic 0x5A6B7C8D as the [12..15] placeholder, then overwritten)
 *   - AppBusinessV2 20-byte header + JSON body
 *       [0]=1 [1]=2 | [2..3]=opcode(BE16) | [4]=type(2=PUSH request|8 compressed)
 *       [5]=0 | [6..7]=transactionId(BE16) | [8..11]=CRC32(body)(BE32)
 *       [12..15]=totalBodyLen(BE32) | [16..19]=fragmentOffset(BE32)
 *   - Business session: allocToken (opcode 1, null body) first, then real ops.
 *
 *   - Command bodies are wrapped like the app's TMPParams: {"config_version": <ms>, "params": {…}};
 *     replies are {"error_code": n, "result": {…}}. Writes are rejected without the wrapper.
 *
 * Verified on an X55 (fw 1.7.5): port forwarding list / add / modify / delete. Other write
 * opcodes (NICKNAME_SET, CLIENT_LIST_BLOCK, …) use the same framing but are untested.
 */
import { createHash } from "node:crypto"
import { unzipSync } from "node:zlib"
import { Client, type ClientChannel } from "ssh2"
import { DecoError } from "./common.ts"

export const TMP_SSH_PORT = 20001
const TMP_SERVER_PORT = 20002

// ---- TMP / AppBusinessV2 constants ----
const TMP_PROTO = 1
const TMP_VER = 1
const TMP_MAGIC = 0x5a6b7c8d
const APP_PROTO = 1
const APP_VER = 2
const TYPE_PUSH = 2
/** asks for the next block of a long reply (the app's TYPE_DATA_PULL) */
const TYPE_PULL = 4
/** long replies come in blocks of this size; the client pulls each one after the first */
const PULL_BLOCK = 8156

/** Business opcodes (from the decompiled app's opcode table). */
export const Op = {
  ALLOC_TOKEN: 1,
  DEVICE_LIST_GET: 16399, // 0x400F
  CLIENT_LIST_GET: 16402,
  // --- writes (framing identical; UNTESTED on hardware — gate behind a no-op probe) ---
  NICKNAME_SET: 16387,
  CLIENT_LIST_BLOCK: 16407,
  BLOCKED_LIST_UNBLOCK: 16409,
  PARENT_CTRL_INTERNET_BLOCK: 16430,
  PORT_FORWARDING_LIST_GET: 16560,
  PORT_FORWARDING_ADD: 16561,
  PORT_FORWARDING_MODIFY: 16562,
  PORT_FORWARDING_DELETE: 16563,
  IP_RESERVATION_LIST_ADD: 16577,
  DEVICE_NETWORK_REMOVE: 16919,
  // --- network settings (bodies as the app's beans; see server/deco/network.ts) ---
  IPV4_GET: 16388,
  IPV4_SET: 16389,
  IPV6_GET: 16390,
  IPV6_SET: 16391,
  OPERATION_MODE_GET: 16544,
  OPERATION_MODE_SET: 16545,
  DDNS_GET: 16592,
  DDNS_SET: 16593,
  VLAN_GET: 16909,
  VLAN_SET: 16910,
  LAN_IP_GET: 16913,
  LAN_IP_SET: 16914,
  DHCP_GET: 16915,
  DHCP_SET: 16916,
  UPNP_GET: 16970,
  UPNP_SET: 16971,
  DMZ_GET: 17192,
  DMZ_SET: 17193,
  // --- advanced Wi-Fi (bodies as the app's beans; see server/deco/wifi.ts) ---
  AUTO_LED_GET: 16410,
  AUTO_LED_SET: 16411,
  WIFI_SCHEDULE_GET: 17346,
  WIFI_SCHEDULE_SET: 17347,
  WIRELESS_SET: 16392,
  WIRELESS_GET: 16393,
  FAST_ROAMING_GET: 16904,
  FAST_ROAMING_SET: 16905,
  BEAMFORMING_GET: 16923,
  BEAMFORMING_SET: 16924,
  CHANNEL_GET: 17136,
  CHANNEL_SET: 17137,
  // --- speed test and QoS (bodies as the app's beans; see server/deco/qos.ts) ---
  SPEEDTEST_INFO_GET: 16400,
  SPEEDTEST_START: 16401,
  CLIENT_LIST_SET: 16403,
  QOS_MODE_GET: 16438,
  QOS_MODE_SET: 16439,
  BANDWIDTH_GET: 16921,
  BANDWIDTH_SET: 16922,
  // --- parental controls, HomeShield profiles (verified on an X55; see server/deco/parental.ts) ---
  PARENTAL_OWNER_LIST_GET: 17008,
  PARENTAL_OWNER_ADD: 17009,
  PARENTAL_OWNER_LIST_REMOVE: 17010,
  PARENTAL_OWNER_MODIFY: 17011,
  // --- scheduled maintenance (bodies as the app's beans; see server/deco/maintenance.ts) ---
  FW_AUTO_UPDATE_GET: 17022,
  FW_AUTO_UPDATE_SET: 17023,
  REBOOT_SCHEDULE_GET: 17120,
  REBOOT_SCHEDULE_SET: 17121,
  // --- mesh management (bodies as the app's beans; see server/deco/mesh.ts) ---
  DEVICE_LIST_REMOVE: 16418,
  WIRED_QUICK_MESH_CONFIG_GET: 16555,
  WIRED_QUICK_MESH_CONFIG_SET: 16556,
  // --- VPN server and client (bodies as the app's beans; see server/deco/vpn.ts) ---
  VPN_SERVER_INFO_GET: 17248,
  VPN_SERVER_ADD: 17250,
  VPN_SERVER_REMOVE: 17251,
  VPN_SERVER_MODIFY: 17252,
  VPN_SERVER_CLIENT_DISCONNECT_SET: 17253,
  VPN_SERVER_ACCOUNT_ADD: 17254,
  VPN_SERVER_ACCOUNT_REMOVE: 17255,
  VPN_SERVER_ACCOUNT_MODIFY: 17256,
  OPENVPN_CERT_EXPORT_GET: 17257,
  OPENVPN_CERT_GET: 17258,
  WIREGUARDVPN_KEY_RENEW: 17259,
  WIREGUARDVPN_CONFIG_GET: 17261,
  WIREGUARDVPN_ACCOUNT_DEFAULT_GET: 17262,
  VPN_CLIENT_INFO_GET: 17264,
  VPN_CLIENT_INFO_SET: 17265,
  VPN_CLIENT_SERVER_LIST_GET: 17266,
  VPN_CLIENT_SERVER_ADD: 17267,
  VPN_CLIENT_SERVER_REMOVE: 17268,
  VPN_CLIENT_SERVER_MODIFY: 17269,
} as const

export interface LocalCredential {
  username: string
  password: string
}

/**
 * Derive the router's local SSH/TMP credential from a TP-Link account.
 * The account e-mail is the one the owner registered with (not necessarily any
 * other address they use). The password is used verbatim.
 */
export function deriveLocalCredential(accountEmail: string, accountPassword: string): LocalCredential {
  const email = accountEmail.trim()
  return {
    username: createHash("sha1").update(email, "utf8").digest("hex"),
    password: accountPassword,
  }
}

// ---- CRC32 (IEEE 802.3, == java.util.zip.CRC32) ----
const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function buildBusiness(opcode: number, tid: number, body: Buffer): Buffer {
  const h = Buffer.alloc(20)
  h[0] = APP_PROTO
  h[1] = APP_VER
  h.writeUInt16BE(opcode & 0xffff, 2)
  h[4] = TYPE_PUSH
  h[5] = 0
  h.writeUInt16BE(tid & 0xffff, 6)
  h.writeUInt32BE(body.length ? crc32(body) : 0, 8)
  h.writeUInt32BE(body.length, 12)
  h.writeUInt32BE(0, 16)
  return Buffer.concat([h, body])
}

/** A pull for the block of `opcode`'s reply that starts at `offset` (no body, like the app's). */
function buildPull(opcode: number, tid: number, offset: number): Buffer {
  const h = Buffer.alloc(20)
  h[0] = APP_PROTO
  h[1] = APP_VER
  h.writeUInt16BE(opcode & 0xffff, 2)
  h[4] = TYPE_PULL
  h.writeUInt16BE(tid & 0xffff, 6)
  h.writeUInt32BE(offset, 16)
  return h
}

function buildTmpControl(type: number, code = 0): Buffer {
  return Buffer.from([TMP_PROTO, TMP_VER, type & 0xff, code & 0xff])
}

let tmpSeq = 1
function buildTmpData(payload: Buffer): Buffer {
  const pkt = Buffer.alloc(16 + payload.length)
  pkt[0] = TMP_PROTO
  pkt[1] = TMP_VER
  pkt[2] = 5
  pkt[3] = 0
  pkt.writeUInt16BE(payload.length, 4)
  pkt[6] = 0
  pkt[7] = 0
  pkt.writeUInt32BE(tmpSeq++ >>> 0, 8)
  pkt.writeUInt32BE(TMP_MAGIC, 12)
  payload.copy(pkt, 16)
  pkt.writeUInt32BE(crc32(pkt), 12)
  return pkt
}

interface TmpPacket {
  type: number
  code: number
  payload: Buffer
}

function makeTmpReader(stream: ClientChannel) {
  let buf = Buffer.alloc(0)
  const waiters: Array<(p: TmpPacket) => void> = []
  const queue: TmpPacket[] = []
  const headerLen = (type: number) => (type >= 4 && type <= 6 ? 16 : 4)
  function tryParse() {
    while (buf.length >= 4) {
      const type = buf[2]
      const hl = headerLen(type)
      if (buf.length < hl) break
      let total = hl
      if (hl === 16) total = hl + buf.readUInt16BE(4)
      if (buf.length < total) break
      const pkt: TmpPacket = { type, code: buf[3], payload: buf.subarray(hl, total) }
      buf = buf.subarray(total)
      const w = waiters.shift()
      if (w) w(pkt)
      else queue.push(pkt)
    }
  }
  stream.on("data", (d: Buffer) => {
    buf = Buffer.concat([buf, d])
    tryParse()
  })
  return {
    next(timeoutMs = 6000): Promise<TmpPacket> {
      const q = queue.shift()
      if (q) return Promise.resolve(q)
      return new Promise<TmpPacket>((resolve, reject) => {
        const t = setTimeout(() => {
          const i = waiters.indexOf(w)
          if (i >= 0) waiters.splice(i, 1)
          reject(new Error("timeout waiting for TMP packet"))
        }, timeoutMs)
        const w = (p: TmpPacket) => {
          clearTimeout(t)
          resolve(p)
        }
        waiters.push(w)
      })
    },
  }
}

export interface BusinessReply {
  opcode: number
  code: number
  tid: number
  /** set when the body is compressed (type bit 8) */
  compressed: boolean
  /** length of the whole body across fragments */
  totalLen: number
  /** where this fragment's body goes in the whole body */
  offset: number
  body: Buffer
}
function parseBusinessReply(p: Buffer): BusinessReply {
  return {
    opcode: p.length >= 4 ? p.readUInt16BE(2) : -1,
    compressed: p.length >= 5 ? (p[4] & 8) !== 0 : false,
    code: p.length >= 6 ? p[5] : -1,
    tid: p.length >= 8 ? p.readUInt16BE(6) : -1,
    totalLen: p.length >= 16 ? p.readUInt32BE(12) : 0,
    offset: p.length >= 20 ? p.readUInt32BE(16) : 0,
    body: p.length >= 20 ? p.subarray(20) : Buffer.alloc(0),
  }
}

export class TmpError extends Error {
  constructor(message: string, public code?: number) {
    super(message)
  }
}

/**
 * One local TMP session to a Deco node. Opens an SSH connection to :20001,
 * tunnels to the tmpServer on 127.0.0.1:20002, completes the handshake and
 * allocates a business token. Reuse for multiple requests, then close().
 */
export class TmpClient {
  private conn?: Client
  private stream?: ClientChannel
  private reader?: ReturnType<typeof makeTmpReader>
  private tid = 1

  constructor(
    private host: string,
    private cred: LocalCredential,
  ) {}

  async connect(timeoutMs = 15000): Promise<void> {
    const conn = new Client()
    this.conn = conn
    await new Promise<void>((resolve, reject) => {
      conn.on("ready", resolve)
      conn.on("error", (e) =>
        reject(new TmpError(/authentication/i.test(e.message) ? "tmp_auth_failed" : e.message)),
      )
      conn.connect({
        host: this.host,
        port: TMP_SSH_PORT,
        username: this.cred.username,
        password: this.cred.password,
        readyTimeout: timeoutMs,
        algorithms: {
          serverHostKey: ["ssh-rsa", "rsa-sha2-256", "rsa-sha2-512", "ssh-ed25519", "ecdsa-sha2-nistp256"],
        },
      })
    })

    const stream = await new Promise<ClientChannel>((resolve, reject) => {
      conn.forwardOut("127.0.0.1", 0, "127.0.0.1", TMP_SERVER_PORT, (err, ch) =>
        err ? reject(new TmpError("tmp_tunnel_failed: " + err.message)) : resolve(ch),
      )
    })
    this.stream = stream
    this.reader = makeTmpReader(stream)

    // 3-way handshake
    stream.write(buildTmpControl(1))
    const ack = await this.reader.next()
    if (ack.type !== 2) throw new TmpError("tmp_handshake_failed")
    stream.write(buildTmpControl(2))

    // business token
    await this.request(Op.ALLOC_TOKEN, null)
  }

  /** Send one business op and await its reply. `body` is JSON-encoded (null => empty). */
  async request(opcode: number, body: unknown): Promise<BusinessReply> {
    const wait = 10_000
    if (!this.stream || !this.reader) throw new TmpError("tmp_not_connected")
    const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), "utf8")
    const tid = this.tid++
    this.stream.write(buildTmpData(buildBusiness(opcode, tid, payload)))
    const first = await this.nextData(wait)
    const total = first.totalLen
    if (first.body.length >= total) return first
    // Long replies come in blocks of PULL_BLOCK bytes: the first arrives on its own, the client pulls
    // each next one (seen on the X55's client list). A block may itself arrive in several fragments.
    const whole = Buffer.alloc(total)
    let got = 0
    const take = (r: BusinessReply) => {
      const at = r.offset > 0 ? r.offset : got
      if (at + r.body.length > total) throw new TmpError("tmp_bad_fragment")
      r.body.copy(whole, at)
      got += r.body.length
    }
    take(first)
    while (got < total) {
      if (got % PULL_BLOCK === 0) this.stream.write(buildTmpData(buildPull(opcode, tid, got)))
      const more = await this.nextData(wait)
      if (!more.body.length) throw new TmpError("tmp_bad_fragment")
      take(more)
    }
    return { ...first, body: whole }
  }

  private async nextData(timeoutMs: number): Promise<BusinessReply> {
    for (;;) {
      const pkt = await this.reader!.next(timeoutMs)
      if (pkt.type === 5) return parseBusinessReply(pkt.payload)
      // anything else (keep-alives, acks) carries no reply
    }
  }

  /**
   * Sends one op (wrapped like the app does) and returns its `result`. Replies look like {"error_code":0,"result":{…}};
   * a non-zero error_code (or business code) becomes a DecoError.
   */
  async call<T = Record<string, any>>(opcode: number, params: unknown): Promise<T> {
    // The app wraps every mesh command as TMPParams {config_version, params} (Gson drops a null params).
    // Reads work without it, but writes are rejected (-2303 / "invalid args") unless it is there.
    const body = params == null ? { config_version: Date.now() } : { config_version: Date.now(), params }
    const r = await this.request(opcode, body)
    let text = ""
    if (r.body.length) {
      try {
        text = (r.compressed ? unzipSync(r.body) : r.body).toString("utf8")
      } catch {
        text = r.body.toString("utf8")
      }
    }
    let json: Record<string, any> = {}
    try {
      json = text ? JSON.parse(text) : {}
    } catch {
      throw new DecoError("router_bad_reply", "The router sent a reply the dashboard could not read", 502)
    }
    const code = Number(json.error_code ?? (r.code || 0))
    if (code !== 0) {
      // Rule data only (the credential is never part of a business body): enough to see what the router refused.
      // -2303 ("Invalid Service Type.") is expected once per process: the port-forwarding code retries other spellings.
      if (code !== -2303) console.warn(`[tmp] op ${opcode} failed with ${code}; sent ${JSON.stringify(body)}; got ${text.slice(0, 500)}`)
      throw new DecoError("router_error", `The router returned error ${code}`, 502, code, { code })
    }
    return (json.result ?? {}) as T
  }

  /** READ: full device list (both mesh nodes). Proven. */
  async deviceListGet(): Promise<unknown> {
    const r = await this.request(Op.DEVICE_LIST_GET, {})
    if (r.code !== 0) throw new TmpError("tmp_device_list_failed", r.code)
    return JSON.parse(r.body.toString("utf8"))
  }

  close(): void {
    try {
      this.stream?.end()
    } catch {
      /* ignore */
    }
    try {
      this.conn?.end()
    } catch {
      /* ignore */
    }
    this.conn = undefined
    this.stream = undefined
    this.reader = undefined
  }
}

/**
 * Reads the router's SSH lockout state without spending a password attempt: TP-Link's
 * Dropbear lists remainAttempts / failedAttempts among the auth methods it offers after
 * a "none" login. Null when the router does not say (or cannot be reached).
 */
export function tmpLockState(host: string, timeoutMs = 8000): Promise<{ remain: number; failed: number } | null> {
  return new Promise((resolve) => {
    const conn = new Client()
    let done = false
    const finish = (v: { remain: number; failed: number } | null) => {
      if (done) return
      done = true
      try {
        conn.end()
      } catch {
        /* ignore */
      }
      resolve(v)
    }
    conn.on("ready", () => finish(null))
    conn.on("error", () => finish(null))
    conn.connect({
      host,
      port: TMP_SSH_PORT,
      username: "admin",
      readyTimeout: timeoutMs,
      authHandler: (methodsLeft: string[] | null) => {
        if (methodsLeft === null) return "none"
        const flat = methodsLeft.join(",")
        const remain = /remainAttempts[^0-9-]*(-?\d+)/i.exec(flat)
        const failed = /failedAttempts[^0-9-]*(-?\d+)/i.exec(flat)
        finish(remain ? { remain: Number(remain[1]), failed: failed ? Number(failed[1]) : 0 } : null)
        return false
      },
      algorithms: {
        serverHostKey: ["ssh-rsa", "rsa-sha2-256", "rsa-sha2-512", "ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp521"],
      },
    } as any)
    setTimeout(() => finish(null), timeoutMs + 1000).unref()
  })
}

/**
 * Owns the router's local TMP channel for one dashboard login. Requests are run one at a
 * time on a fresh connection. The router locks its SSH for two hours after 10 failed
 * logins, so a credential that was rejected once is never tried again, and a new one is
 * only tried while the router still has attempts to spare.
 */
export class TmpChannel {
  private email?: string
  private verified = false
  private rejected?: string
  private queue: Promise<unknown> = Promise.resolve()
  private host: string

  /** `router` may be a bare address or the web URL ("https://192.168.1.254"); only the host is used. */
  constructor(
    router: string,
    private password: string,
  ) {
    let host = router.trim()
    try {
      if (/^[a-z]+:\/\//i.test(host)) host = new URL(host).hostname
    } catch {
      /* keep as given */
    }
    this.host = host.replace(/^\[(.*)\]$/, "$1")
  }

  get account(): string | undefined {
    return this.email
  }

  setAccount(email: string | undefined) {
    const next = email?.trim() || undefined
    if (next === this.email) return
    this.email = next
    this.verified = false
  }

  run<T>(fn: (c: TmpClient) => Promise<T>): Promise<T> {
    const p = this.queue.then(() => this.runNow(fn))
    this.queue = p.catch(() => {})
    return p
  }

  private async runNow<T>(fn: (c: TmpClient) => Promise<T>): Promise<T> {
    const email = this.email
    if (!email) throw new DecoError("tmp_account_required", "Enter the e-mail of the TP-Link account that owns the Deco", 409)
    if (this.rejected === email) throw new DecoError("tmp_auth_failed", "The router did not accept this TP-Link account", 403)
    if (!this.verified) {
      const lock = await tmpLockState(this.host)
      if (lock && lock.remain <= 2) {
        throw new DecoError("tmp_locked", "The router has locked its local login after too many failed attempts; try again in two hours", 423)
      }
    }
    const client = new TmpClient(this.host, deriveLocalCredential(email, this.password))
    try {
      try {
        await client.connect()
      } catch (err) {
        if (err instanceof TmpError && err.message === "tmp_auth_failed") {
          this.rejected = email
          throw new DecoError("tmp_auth_failed", "The router did not accept this TP-Link account", 403)
        }
        if (err instanceof DecoError) throw err
        throw new DecoError("tmp_unreachable", `Could not open the router's local control channel: ${(err as Error).message}`, 502)
      }
      this.verified = true
      try {
        return await fn(client)
      } catch (err) {
        if (err instanceof Error && err.message === "timeout waiting for TMP packet") {
          throw new DecoError("tmp_timeout", "The Deco took too long to answer over its local app channel", 504)
        }
        throw err
      }
    } finally {
      client.close()
    }
  }
}

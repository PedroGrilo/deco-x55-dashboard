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
 * READS are proven end-to-end. WRITES (NICKNAME_SET 16387, CLIENT_LIST_BLOCK 16407,
 * IP_RESERVATION_LIST_ADD 16577, PORT_FORWARDING_ADD 16561, …) use this same framing
 * but are NOT yet confirmed on hardware — see runSafeWriteProbe() and keep them gated
 * until a no-op write round-trips.
 */
import { createHash } from "node:crypto"
import { Client, type ClientChannel } from "ssh2"

export const TMP_SSH_PORT = 20001
const TMP_SERVER_PORT = 20002

// ---- TMP / AppBusinessV2 constants ----
const TMP_PROTO = 1
const TMP_VER = 1
const TMP_MAGIC = 0x5a6b7c8d
const APP_PROTO = 1
const APP_VER = 2
const TYPE_PUSH = 2

/** Business opcodes (from the decompiled app's opcode table). */
export const Op = {
  ALLOC_TOKEN: 1,
  DEVICE_LIST_GET: 16399, // 0x400F
  CLIENT_LIST_GET: 16405,
  // --- writes (framing identical; UNTESTED on hardware — gate behind a no-op probe) ---
  NICKNAME_SET: 16387,
  CLIENT_LIST_BLOCK: 16407,
  BLOCKED_LIST_UNBLOCK: 16409,
  PARENT_CTRL_INTERNET_BLOCK: 16430,
  PORT_FORWARDING_ADD: 16561,
  IP_RESERVATION_LIST_ADD: 16577,
  DEVICE_NETWORK_REMOVE: 16919,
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
  body: Buffer
}
function parseBusinessReply(p: Buffer): BusinessReply {
  return {
    opcode: p.length >= 4 ? p.readUInt16BE(2) : -1,
    code: p.length >= 6 ? p[5] : -1,
    tid: p.length >= 8 ? p.readUInt16BE(6) : -1,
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
    if (!this.stream || !this.reader) throw new TmpError("tmp_not_connected")
    const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), "utf8")
    this.stream.write(buildTmpData(buildBusiness(opcode, this.tid++, payload)))
    const rep = await this.reader.next()
    return parseBusinessReply(rep.payload)
  }

  /** READ: full device list (both mesh nodes). Proven. */
  async deviceListGet(): Promise<unknown> {
    const r = await this.request(Op.DEVICE_LIST_GET, {})
    if (r.code !== 0) throw new TmpError("tmp_device_list_failed", r.code)
    return JSON.parse(r.body.toString("utf8"))
  }

  close(): void {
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

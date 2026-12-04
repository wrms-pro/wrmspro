import { createHash, createPublicKey, randomBytes, verify as cryptoVerify } from 'node:crypto'
import { db } from '@/lib/db'

const CHALLENGE_TTL_MS = 5 * 60 * 1000

export function bufferToBase64Url(buf: Uint8Array | Buffer): string {
  return Buffer.from(buf).toString('base64url')
}

export function base64UrlToBuffer(str: string): Buffer {
  return Buffer.from(str, 'base64url')
}

export function resolveRpInfo(originHeader?: string | null): {
  rpId: string
  expectedOrigins: string[]
} {
  const configuredUrl =
    process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || 'http://localhost:3000'
  const origins = new Set<string>()
  let rpId = 'localhost'

  for (const candidate of [originHeader, configuredUrl]) {
    if (!candidate) continue
    try {
      const parsed = new URL(candidate)
      origins.add(parsed.origin)
      if (!originHeader || candidate === originHeader) {
        rpId = parsed.hostname
      }
    } catch {
      // Ignore invalid origin strings
    }
  }

  return { rpId, expectedOrigins: Array.from(origins) }
}

export async function createWebAuthnChallenge(
  kind: 'registration' | 'authentication',
  userId?: string
): Promise<string> {
  const challenge = bufferToBase64Url(randomBytes(32))
  const identifier = `passkey:${kind}:${challenge}`
  await db.verification.create({
    data: {
      identifier,
      value: JSON.stringify({ userId: userId ?? null, kind }),
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    },
  })
  return challenge
}

export async function consumeWebAuthnChallenge(
  kind: 'registration' | 'authentication',
  challenge: string
): Promise<{ userId: string | null } | null> {
  const identifier = `passkey:${kind}:${challenge}`
  const record = await db.verification.findUnique({ where: { identifier } })
  if (!record) return null
  await db.verification.delete({ where: { id: record.id } }).catch(() => undefined)
  if (record.expiresAt < new Date()) return null
  try {
    const parsed = JSON.parse(record.value) as { userId?: string | null; kind?: string }
    if (parsed.kind !== kind) return null
    return { userId: parsed.userId ?? null }
  } catch {
    return null
  }
}

/**
 * Minimal RFC 8949 CBOR decoder supporting WebAuthn attestationObject & COSE keys.
 */
export function decodeCbor(
  bytes: Uint8Array,
  initialOffset = 0
): { value: unknown; nextOffset: number } {
  let offset = initialOffset

  function readUint(lenBytes: number): number {
    let val = 0
    for (let i = 0; i < lenBytes; i++) {
      val = val * 256 + bytes[offset++]
    }
    return val
  }

  function readArg(info: number): number {
    if (info < 24) return info
    if (info === 24) return readUint(1)
    if (info === 25) return readUint(2)
    if (info === 26) return readUint(4)
    if (info === 27) return readUint(8)
    throw new Error(`Unsupported CBOR additional info: ${info}`)
  }

  function readNext(): unknown {
    if (offset >= bytes.length) throw new Error('Unexpected end of CBOR data')
    const initial = bytes[offset++]
    const major = initial >> 5
    const info = initial & 0x1f

    if (major === 0) return readArg(info)
    if (major === 1) return -1 - readArg(info)
    if (major === 2) {
      const len = readArg(info)
      const slice = bytes.slice(offset, offset + len)
      offset += len
      return Buffer.from(slice)
    }
    if (major === 3) {
      const len = readArg(info)
      const slice = bytes.slice(offset, offset + len)
      offset += len
      return Buffer.from(slice).toString('utf8')
    }
    if (major === 4) {
      const len = readArg(info)
      const arr: unknown[] = []
      for (let i = 0; i < len; i++) arr.push(readNext())
      return arr
    }
    if (major === 5) {
      const len = readArg(info)
      const map = new Map<unknown, unknown>()
      for (let i = 0; i < len; i++) {
        const k = readNext()
        const v = readNext()
        map.set(k, v)
      }
      return map
    }
    if (major === 7) {
      if (info === 20) return false
      if (info === 21) return true
      if (info === 22) return null
      if (info === 23) return undefined
    }
    throw new Error(`Unsupported CBOR major type: ${major}`)
  }

  const value = readNext()
  return { value, nextOffset: offset }
}

function encodeDerLength(len: number): Buffer {
  if (len < 128) return Buffer.from([len])
  if (len < 256) return Buffer.from([0x81, len])
  return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff])
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), encodeDerLength(content.length), content])
}

/**
 * Converts a COSE public key Map (EC2 ES256, RSA RS256, or OKP Ed25519) into a PEM SPKI public key.
 */
export function coseKeyToSpkiPem(coseMap: Map<unknown, unknown>): {
  pem: string
  alg: 'ES256' | 'RS256' | 'EdDSA'
} {
  const kty = coseMap.get(1)
  const alg = coseMap.get(3)

  // EC2 (P-256 / ES256)
  if (kty === 2 && alg === -7) {
    const x = coseMap.get(-2) as Buffer
    const y = coseMap.get(-3) as Buffer
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error('Malformed EC2 COSE key coordinates')
    }
    const point = Buffer.concat([Buffer.from([0x04]), x, y])
    // OID 1.2.840.10045.2.1 (ecPublicKey) + OID 1.2.840.10045.3.1.7 (prime256v1)
    const algId = derTag(
      0x30,
      Buffer.from([
        0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce,
        0x3d, 0x03, 0x01, 0x07,
      ])
    )
    const bitString = derTag(0x03, Buffer.concat([Buffer.from([0x00]), point]))
    const spki = derTag(0x30, Buffer.concat([algId, bitString]))
    const pem = `-----BEGIN PUBLIC KEY-----\n${spki
      .toString('base64')
      .match(/.{1,64}/g)
      ?.join('\n')}\n-----END PUBLIC KEY-----`
    return { pem, alg: 'ES256' }
  }

  // RSA (RS256)
  if (kty === 3 && alg === -257) {
    const n = coseMap.get(-1) as Buffer
    const e = coseMap.get(-2) as Buffer
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error('Malformed RSA COSE key components')
    }
    const padPositive = (buf: Buffer) =>
      buf[0] & 0x80 ? Buffer.concat([Buffer.from([0x00]), buf]) : buf
    const rsaPubKey = derTag(
      0x30,
      Buffer.concat([derTag(0x02, padPositive(n)), derTag(0x02, padPositive(e))])
    )
    // OID 1.2.840.113549.1.1.1 (rsaEncryption) NULL
    const algId = derTag(
      0x30,
      Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00])
    )
    const bitString = derTag(0x03, Buffer.concat([Buffer.from([0x00]), rsaPubKey]))
    const spki = derTag(0x30, Buffer.concat([algId, bitString]))
    const pem = `-----BEGIN PUBLIC KEY-----\n${spki
      .toString('base64')
      .match(/.{1,64}/g)
      ?.join('\n')}\n-----END PUBLIC KEY-----`
    return { pem, alg: 'RS256' }
  }

  // OKP Ed25519 (EdDSA)
  if (kty === 1 && alg === -8) {
    const x = coseMap.get(-2) as Buffer
    if (!Buffer.isBuffer(x)) {
      throw new Error('Malformed OKP COSE key')
    }
    const algId = derTag(0x30, Buffer.from([0x06, 0x03, 0x2b, 0x65, 0x70]))
    const bitString = derTag(0x03, Buffer.concat([Buffer.from([0x00]), x]))
    const spki = derTag(0x30, Buffer.concat([algId, bitString]))
    const pem = `-----BEGIN PUBLIC KEY-----\n${spki
      .toString('base64')
      .match(/.{1,64}/g)
      ?.join('\n')}\n-----END PUBLIC KEY-----`
    return { pem, alg: 'EdDSA' }
  }

  throw new Error(`Unsupported passkey COSE key algorithm (${String(kty)}/${String(alg)})`)
}

export interface ParsedAttestation {
  credentialID: string
  publicKeyJson: string
  counter: number
  aaguid: string
  deviceType: 'singleDevice' | 'multiDevice'
  backedUp: boolean
}

export function verifyAndParseAttestation(params: {
  clientDataJSON: string
  attestationObject: string
  expectedChallenge: string
  rpId: string
  expectedOrigins: string[]
}): ParsedAttestation {
  const clientDataRaw = base64UrlToBuffer(params.clientDataJSON)
  const clientData = JSON.parse(clientDataRaw.toString('utf8')) as {
    type?: string
    challenge?: string
    origin?: string
  }

  if (clientData.type !== 'webauthn.create') {
    throw new Error('Invalid WebAuthn ceremony type')
  }
  if (clientData.challenge !== params.expectedChallenge) {
    throw new Error('Passkey challenge mismatch')
  }
  if (
    params.expectedOrigins.length > 0 &&
    clientData.origin &&
    !params.expectedOrigins.includes(clientData.origin)
  ) {
    throw new Error('Passkey origin mismatch')
  }

  const attBytes = base64UrlToBuffer(params.attestationObject)
  const { value: attMap } = decodeCbor(attBytes)
  if (!(attMap instanceof Map)) {
    throw new Error('Invalid attestationObject')
  }

  const authData = attMap.get('authData')
  if (!Buffer.isBuffer(authData) || authData.length < 55) {
    throw new Error('Invalid authenticator data')
  }

  const rpIdHash = authData.subarray(0, 32)
  const expectedRpHash = createHash('sha256').update(params.rpId).digest()
  if (!rpIdHash.equals(expectedRpHash)) {
    throw new Error('RP ID hash mismatch')
  }

  const flags = authData[32]
  const userPresent = Boolean(flags & 0x01)
  const attestedCredData = Boolean(flags & 0x40)
  const backupEligible = Boolean(flags & 0x08)
  const backedUp = Boolean(flags & 0x10)

  if (!userPresent || !attestedCredData) {
    throw new Error('Authenticator did not supply attested credential data')
  }

  const counter = authData.readUInt32BE(33)
  const aaguidBuf = authData.subarray(37, 53)
  const aaguidHex = aaguidBuf.toString('hex')
  const aaguid = `${aaguidHex.slice(0, 8)}-${aaguidHex.slice(8, 12)}-${aaguidHex.slice(12, 16)}-${aaguidHex.slice(16, 20)}-${aaguidHex.slice(20)}`

  const credIdLen = authData.readUInt16BE(53)
  const credIdBuf = authData.subarray(55, 55 + credIdLen)
  const coseBytes = authData.subarray(55 + credIdLen)

  const { value: coseVal } = decodeCbor(coseBytes)
  if (!(coseVal instanceof Map)) {
    throw new Error('Invalid COSE public key')
  }

  const { pem, alg } = coseKeyToSpkiPem(coseVal)

  return {
    credentialID: bufferToBase64Url(credIdBuf),
    publicKeyJson: JSON.stringify({ pem, alg }),
    counter,
    aaguid,
    deviceType: backupEligible ? 'multiDevice' : 'singleDevice',
    backedUp,
  }
}

export function verifyWebAuthnAssertion(params: {
  storedPublicKey: string
  storedCounter: number
  clientDataJSON: string
  authenticatorData: string
  signature: string
  expectedChallenge: string
  rpId: string
  expectedOrigins: string[]
}): { newCounter: number } {
  const clientDataRaw = base64UrlToBuffer(params.clientDataJSON)
  const clientData = JSON.parse(clientDataRaw.toString('utf8')) as {
    type?: string
    challenge?: string
    origin?: string
  }

  if (clientData.type !== 'webauthn.get') {
    throw new Error('Invalid assertion type')
  }
  if (clientData.challenge !== params.expectedChallenge) {
    throw new Error('Passkey challenge mismatch')
  }
  if (
    params.expectedOrigins.length > 0 &&
    clientData.origin &&
    !params.expectedOrigins.includes(clientData.origin)
  ) {
    throw new Error('Passkey origin mismatch')
  }

  const authData = base64UrlToBuffer(params.authenticatorData)
  if (authData.length < 37) {
    throw new Error('Invalid authenticator data')
  }

  const rpIdHash = authData.subarray(0, 32)
  const expectedRpHash = createHash('sha256').update(params.rpId).digest()
  if (!rpIdHash.equals(expectedRpHash)) {
    throw new Error('RP ID hash mismatch')
  }

  const flags = authData[32]
  if (!(flags & 0x01)) {
    throw new Error('User presence flag missing')
  }

  const newCounter = authData.readUInt32BE(33)
  if (params.storedCounter > 0 && newCounter <= params.storedCounter) {
    throw new Error('Passkey signature counter anomaly detected')
  }

  const clientDataHash = createHash('sha256').update(clientDataRaw).digest()
  const signedPayload = Buffer.concat([authData, clientDataHash])
  const signatureBuf = base64UrlToBuffer(params.signature)

  const parsedKey = JSON.parse(params.storedPublicKey) as { pem: string; alg: string }
  const keyObj = createPublicKey(parsedKey.pem)

  const algorithm = parsedKey.alg === 'EdDSA' ? null : 'sha256'
  const valid = cryptoVerify(algorithm, signedPayload, keyObj, signatureBuf)
  if (!valid) {
    throw new Error('Passkey signature verification failed')
  }

  return { newCounter }
}

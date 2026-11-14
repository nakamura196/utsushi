// Encrypted cookie values (AES-256-GCM).
//
// The session cookie carries the user's GitHub token, so its value must be
// unreadable and tamper-proof without the Worker's key. AES-GCM gives both:
// a changed byte makes decryption fail. The cookie name is bound in as
// additional data, so a value sealed for one cookie cannot be replayed as
// another (e.g. the OAuth state cookie as a session).

const IV_BYTES = 12

function toBase64Url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const keyCache = new Map<string, Promise<CryptoKey>>()

/** Import the base64(url) 32-byte secret once per isolate. */
export function importKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret)
  if (!key) {
    const raw = fromBase64Url(secret.trim())
    if (raw.length !== 32) {
      throw new Error('SESSION_KEY must be 32 bytes, base64-encoded')
    }
    key = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
    keyCache.set(secret, key)
  }
  return key
}

/** Seal `payload` (JSON) with an expiry; `purpose` is the cookie name. */
export async function seal(
  secret: string,
  purpose: string,
  payload: unknown,
  maxAgeSeconds: number,
  now = Date.now(),
): Promise<string> {
  const key = await importKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const body = JSON.stringify({ p: payload, exp: Math.floor(now / 1000) + maxAgeSeconds })
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(purpose) },
      key,
      new TextEncoder().encode(body),
    ),
  )
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv)
  out.set(ct, iv.length)
  return toBase64Url(out)
}

/** Open a sealed value; null if missing, tampered, for another purpose, or expired. */
export async function unseal<T>(
  secret: string,
  purpose: string,
  value: string | undefined,
  now = Date.now(),
): Promise<T | null> {
  if (!value) return null
  try {
    const key = await importKey(secret)
    const bytes = fromBase64Url(value)
    if (bytes.length <= IV_BYTES) return null
    const pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.slice(0, IV_BYTES),
        additionalData: new TextEncoder().encode(purpose),
      },
      key,
      bytes.slice(IV_BYTES),
    )
    const { p, exp } = JSON.parse(new TextDecoder().decode(pt)) as { p: T; exp: number }
    if (typeof exp !== 'number' || exp < Math.floor(now / 1000)) return null
    return p
  } catch {
    return null
  }
}

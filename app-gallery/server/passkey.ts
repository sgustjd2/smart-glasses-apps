// 패스키(WebAuthn). 기기 증명은 받지 않으므로 브라우저가 주는 공개 키(SPKI)를 그대로 쓴다.
import { ApiError, base64url, now, random, sha256, type User } from './common.ts'
import { readBody } from './gallery.ts'

const SECONDS = 5 * 60
const NAME = /^[\p{L}\p{N}_-]{2,20}$/u
const ALGORITHMS: Record<number, { importing: Parameters<typeof crypto.subtle.importKey>[2]; verifying: Parameters<typeof crypto.subtle.verify>[0] }> = {
  [-7]: { importing: { name: 'ECDSA', namedCurve: 'P-256' }, verifying: { name: 'ECDSA', hash: 'SHA-256' } },
  [-257]: { importing: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verifying: { name: 'RSASSA-PKCS1-v1_5' } },
}

const wrong = () => new ApiError(400, '패스키를 확인하지 못했습니다. 다시 해 주세요')

function bytes(value: unknown) {
  if (typeof value !== 'string' || value.length > 4000 || !/^[\w-]+$/.test(value)) throw wrong()
  try {
    return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
  } catch {
    throw wrong()
  }
}

const hash = async (data: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest('SHA-256', data))

function importKey(publicKey: Uint8Array<ArrayBuffer>, alg: number) {
  if (!ALGORITHMS[alg]) throw wrong()
  return crypto.subtle.importKey('spki', publicKey, ALGORITHMS[alg].importing, false, ['verify']).catch(() => {
    throw wrong()
  })
}

async function challenge(db: D1Database, kind: 'register' | 'login', userId: number | null, name: string | null) {
  const value = random()
  await db.batch([
    db.prepare('DELETE FROM challenges WHERE expires_at <= ?').bind(now()),
    db.prepare('INSERT INTO challenges (challenge, kind, user_id, name, expires_at) VALUES (?, ?, ?, ?, ?)').bind(value, kind, userId, name, now() + SECONDS),
  ])
  return value
}

/** 보낸 곳과 한 번만 쓰는 값, 이 사이트의 패스키인지, 본인 확인을 했는지 본다. */
async function check(db: D1Database, url: URL, kind: 'register' | 'login', clientData: unknown, authData: unknown) {
  const client = bytes(clientData)
  const auth = bytes(authData)
  let data: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown }
  try {
    data = JSON.parse(new TextDecoder().decode(client)) ?? {}
  } catch {
    throw wrong()
  }
  if (data.type !== (kind === 'register' ? 'webauthn.create' : 'webauthn.get') || data.origin !== url.origin || data.crossOrigin === true || typeof data.challenge !== 'string') throw wrong()
  // 읽으면서 지워 두 번 쓰지 못하게 한다.
  const asked = await db.prepare('DELETE FROM challenges WHERE challenge = ? AND kind = ? AND expires_at > ? RETURNING user_id, name').bind(data.challenge, kind, now()).first<{ user_id: number | null; name: string | null }>()
  if (!asked) throw new ApiError(400, '시간이 지났습니다. 다시 해 주세요')
  // 1: 사람이 눌렀다. 4: 지문·얼굴·암호로 본인을 확인했다.
  if (auth.length < 37 || (auth[32] & 5) !== 5 || base64url(auth.slice(0, 32)) !== (await sha256(url.hostname))) throw wrong()
  return { asked, client, auth }
}

export async function freeName(db: D1Database, value: unknown) {
  const name = typeof value === 'string' ? value.trim().normalize('NFC') : ''
  if (!NAME.test(name)) throw new ApiError(400, '닉네임은 글자, 숫자, -, _로 2~20자입니다', 'name')
  // 다른 사람의 GitHub 아이디나 정지된 이름도 쓸 수 없다.
  const taken = await db
    .prepare('SELECT 1 FROM users WHERE login = ?1 COLLATE NOCASE OR github_login = ?1 COLLATE NOCASE UNION SELECT 1 FROM bans WHERE login = ?1 COLLATE NOCASE')
    .bind(name)
    .first()
  if (taken) throw new ApiError(409, '이미 쓰는 닉네임입니다', 'name')
  return name
}

/** GitHub 번호보다 훨씬 큰 임의 번호. 지운 계정의 번호를 다시 쓰지 않는다. */
export const newId = () => 2 ** 48 + Number.parseInt([...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, '0')).join(''), 16)

/** 로그인한 사람은 패스키를 더하고, 아니면 새 계정을 만든다. */
export async function registerOptions(db: D1Database, url: URL, request: Request, user: User | null) {
  const name = user ? null : await freeName(db, (await readBody(request)).name)
  const id = user?.id ?? newId()
  const { results } = await db.prepare('SELECT id FROM passkeys WHERE user_id = ?').bind(id).all<{ id: string }>()
  return {
    challenge: await challenge(db, 'register', id, name),
    rpId: url.hostname,
    user: { id: base64url(new TextEncoder().encode(String(id))), name: name ?? user!.login },
    exclude: results.map((row) => row.id),
  }
}

/** 새 계정이면 { id, name }, 패스키만 더했으면 null */
export async function register(db: D1Database, url: URL, request: Request, user: User | null) {
  const { id, publicKey, alg, authData, clientData } = await readBody(request)
  const { asked, auth } = await check(db, url, 'register', clientData, authData)
  // 64: 새 키 정보가 들어 있다. 53번째부터 키 번호의 길이와 키 번호다.
  const length = auth.length > 55 ? (auth[53] << 8) | auth[54] : 0
  if (!(auth[32] & 64) || !length || auth.length < 55 + length || base64url(auth.slice(55, 55 + length)) !== id) throw wrong()
  await importKey(bytes(publicKey), alg as number)
  if (!asked.name && user?.id !== asked.user_id) throw new ApiError(401, '로그인이 풀렸습니다. 다시 로그인해 주세요')
  const key = db.prepare('INSERT INTO passkeys (id, user_id, public_key, alg, at) VALUES (?, ?, ?, ?, ?)').bind(id, asked.user_id, publicKey, alg, now())
  const member = asked.name ? [db.prepare('INSERT INTO users (id, login, joined_at, seen_at) VALUES (?1, ?2, ?3, ?3)').bind(asked.user_id, await freeName(db, asked.name), now())] : []
  await db.batch([...member, key]).catch(() => {
    throw new ApiError(409, '만들지 못했습니다. 다른 닉네임으로 다시 해 주세요', 'name')
  })
  return asked.name ? { id: asked.user_id!, login: asked.name } : null
}

export async function loginOptions(db: D1Database, url: URL) {
  return { challenge: await challenge(db, 'login', null, null), rpId: url.hostname }
}

/** ECDSA 서명은 DER로 온다. WebCrypto는 r과 s를 32바이트씩 이은 것을 받는다. */
function rawSignature(der: Uint8Array) {
  const raw = new Uint8Array(64)
  let at = 2
  for (const end of [32, 64]) {
    if (der[at] !== 2) throw wrong()
    let part = der.slice(at + 2, at + 2 + der[at + 1])
    at += 2 + der[at + 1]
    while (part.length > 32 && part[0] === 0) part = part.slice(1)
    if (part.length > 32) throw wrong()
    raw.set(part, end - part.length)
  }
  return raw
}

/** 확인되면 그 사람의 번호 */
export async function login(db: D1Database, url: URL, request: Request) {
  const { id, authData, clientData, signature } = await readBody(request)
  const { client, auth } = await check(db, url, 'login', clientData, authData)
  const found = await db.prepare('SELECT user_id, public_key, alg FROM passkeys WHERE id = ?').bind(typeof id === 'string' ? id : '').first<{ user_id: number; public_key: string; alg: number }>()
  if (!found) throw new ApiError(404, '이 사이트에 없는 패스키입니다. 계정을 지웠다면 새로 만들어 주세요')
  const signed = new Uint8Array([...auth, ...(await hash(client))])
  const given = bytes(signature)
  const ok = await crypto.subtle.verify(ALGORITHMS[found.alg].verifying, await importKey(bytes(found.public_key), found.alg), found.alg === -7 ? rawSignature(given) : given, signed)
  if (!ok) throw wrong()
  return found.user_id
}

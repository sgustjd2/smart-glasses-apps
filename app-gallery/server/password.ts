// 닉네임과 비밀번호. 무료 요금제는 요청마다 CPU 10ms라서 늘려 계산하는 일은 브라우저가 한다(src/password.ts).
// 서버는 그 결과(proof)에 임의의 소금을 쳐서 해시만 둔다. 비밀번호 원문은 오지 않는다.
import { ApiError, done, now, random, sha256, type User } from './common.ts'
import { readBody } from './gallery.ts'
import { freeName, newId } from './passkey.ts'

const wrong = () => new ApiError(400, '닉네임이나 비밀번호가 맞지 않습니다')
const slow = () => new ApiError(429, '여러 번 시도했습니다. 1분 뒤에 다시 해 주세요')

function proofOf(value: unknown) {
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) throw wrong()
  return value
}

const store = async (proof: string) => {
  const salt = random()
  return `${salt}.${await sha256(salt + proof)}`
}

const matches = async (stored: string, proof: string) => {
  const [salt, hash] = stored.split('.')
  return hash === (await sha256(salt + proof))
}

async function limit(limiter: RateLimit, key: string) {
  if (!(await limiter.limit({ key })).success) throw slow()
}

/** 새 계정의 번호와 닉네임 */
export async function signup(db: D1Database, limiter: RateLimit, request: Request) {
  await limit(limiter, `signup:${request.headers.get('CF-Connecting-IP') ?? ''}`)
  const body = await readBody(request)
  const proof = proofOf(body.proof)
  const name = await freeName(db, body.name)
  const id = newId()
  await db
    .prepare('INSERT INTO users (id, login, password, joined_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?4)')
    .bind(id, name, await store(proof), now())
    .run()
    .catch(() => {
      throw new ApiError(409, '이미 쓰는 닉네임입니다', 'name')
    })
  return id
}

/** 확인되면 그 사람의 번호. 닉네임은 리뷰에 공개되므로 닉네임마다 횟수를 따로 센다. */
export async function login(db: D1Database, limiter: RateLimit, request: Request) {
  const body = await readBody(request)
  const name = typeof body.name === 'string' ? body.name.trim().normalize('NFC') : ''
  await limit(limiter, `login:${name.toLowerCase()}`)
  const proof = proofOf(body.proof)
  const found = await db.prepare('SELECT id, password FROM users WHERE login = ? COLLATE NOCASE').bind(name).first<{ id: number; password: string | null }>()
  if (!found?.password || !(await matches(found.password, proof))) throw wrong()
  return found.id
}

/** 비밀번호를 정하거나 바꾼다. 이미 있으면 지금 것을 확인하고, 다른 기기의 로그인은 끊는다. */
export async function change(db: D1Database, limiter: RateLimit, request: Request, user: User, session: string) {
  await limit(limiter, `change:${user.id}`)
  const body = await readBody(request)
  const proof = proofOf(body.proof)
  const stored = await db.prepare('SELECT password FROM users WHERE id = ?').bind(user.id).first<string>('password')
  if (stored && !(typeof body.current === 'string' && (await matches(stored, body.current)))) throw new ApiError(400, '지금 비밀번호가 맞지 않습니다')
  await db.batch([
    db.prepare('UPDATE users SET password = ? WHERE id = ?').bind(await store(proof), user.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND hash <> ?').bind(user.id, session),
  ])
  return done()
}

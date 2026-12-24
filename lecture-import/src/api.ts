// 서버에서 강의안을 받는다.
import type { ErrorCode, Lecture, LectureItem } from './protocol.ts'

/** 앱에 넣을 때는 app.json whitelist와 같은 고정 HTTPS 주소로 바꾼다. */
const SERVER = 'http://127.0.0.1:8795'
const TIMEOUT_MS = 90_000 // 긴 강의안은 서버가 노션을 여러 번 나눠 읽는다

export type LoadError = ErrorCode | 'offline'
export type Loaded<T> = { ok: true; value: T } | { ok: false; error: LoadError }

async function get<T>(path: string, key: string): Promise<Loaded<T>> {
  try {
    const res = await fetch(SERVER + path, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await res.json()
    return res.ok ? { ok: true, value: body } : { ok: false, error: body.error ?? 'internal' }
  } catch {
    return { ok: false, error: 'offline' }
  }
}

export const loadList = (key: string) => get<{ lectures: LectureItem[] }>('/lectures', key)
export const loadLecture = (key: string, id: string) => get<Lecture>(`/lectures/${id}`, key)

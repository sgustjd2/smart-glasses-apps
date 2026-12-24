// 중계 서버 호출. 제어는 한 번만 보내고, 답을 못 받으면 "모름"이다.
import type { ControlResponse, LgProblem, ListResponse, Power } from './protocol.ts'

const LIST_TIMEOUT_MS = 30_000
/** 서버가 상태를 확인하고 답하는 데 걸리는 최대 시간(약 64초)보다 길어야 한다 */
const CONTROL_TIMEOUT_MS = 70_000

export type Problem = LgProblem | 'unreachable' | 'app-key'
export type ListResult = { ok: true; value: ListResponse } | { ok: false; problem: Problem }
export type Config = { url: string; key: string }

/** 주소에서 앞부분만 남긴다. 쓸 수 없는 주소면 null */
export function normalizeUrl(text: string): string | null {
  try {
    const url = new URL(text.trim())
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.origin : null
  } catch {
    return null
  }
}

export function createApi({ url, key }: Config, fetcher: typeof fetch = (...args) => fetch(...args)) {
  const request = (path: string, timeoutMs: number, body?: object) => fetcher(url + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${key}` },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })

  return {
    async list(): Promise<ListResult> {
      try {
        const res = await request('/appliances', LIST_TIMEOUT_MS)
        if (res.status === 401) return { ok: false, problem: 'app-key' }
        const value = await res.json()
        if (res.ok && (value?.appliances === null || Array.isArray(value?.appliances))) return { ok: true, value }
      } catch {
        // 아래에서 연결 안 됨으로 답한다.
      }
      return { ok: false, problem: 'unreachable' }
    },
    async control(id: string, action: Power): Promise<ControlResponse> {
      try {
        const res = await request(`/appliances/${id}/power`, CONTROL_TIMEOUT_MS, { action })
        if (res.status === 401) return { result: 'failed', reason: '접속 비밀값이 맞지 않습니다', appliance: null }
        const value = await res.json()
        if (res.ok && ['confirmed', 'failed', 'unknown'].includes(value?.result)) return value
      } catch {
        // 서버가 명령을 받았는지 알 수 없다.
      }
      return { result: 'unknown', reason: '서버의 답을 받지 못했습니다', appliance: null }
    },
  }
}

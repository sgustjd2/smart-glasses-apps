// 내 컴퓨터의 서버와 주고받는다. message는 화면에 그대로 보여 준다.
import type { Task } from './tasks.ts'

/** 맥이 처음에 접근을 물으면 답이 늦게 온다 */
const TIMEOUT_MS = 40_000
const MESSAGES: Record<string, string> = {
  permission: '맥에서 미리 알림 접근을 허용해 주세요',
  platform: '맥에서만 됩니다',
  missing: '목록이 바뀌었습니다',
}

async function call(path: string, init?: RequestInit) {
  let code = 'offline'
  try {
    const response = await fetch(path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    const body = await response.json()
    if (response.ok) return body
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(code === 'offline' ? '내 서버에 연결되지 않습니다' : (MESSAGES[code] ?? '미리 알림을 읽지 못했습니다'))
}

export const getTasks = async (): Promise<Task[]> => (await call('./api/tasks')).tasks
export const completeTask = (id: string) => call('./api/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })

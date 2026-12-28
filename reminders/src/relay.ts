// 내 컴퓨터의 서버와 주고받는다. message는 화면에 그대로 보여 준다.
import type { Task } from './tasks.ts'

/** 맥이 처음에 접근을 물으면 답이 늦게 온다 */
const TIMEOUT_MS = 40_000
const MESSAGES: Record<string, string> = {
  permission: '맥에서 미리 알림 접근을 허용해 주세요',
  platform: '맥에서만 됩니다',
  missing: '목록이 바뀌었습니다',
  speech: '음성 인식을 켜지 못했습니다',
}

/** 처음에는 음성 모델을 받느라 오래 걸린다 */
const HEAR_MS = 120_000

const OFFLINE = '내 서버에 연결되지 않습니다'

async function call(path: string, init?: RequestInit, timeout = TIMEOUT_MS) {
  let code = 'offline'
  try {
    const response = await fetch(path, { ...init, signal: AbortSignal.timeout(timeout) })
    const body = await response.json()
    if (response.ok) return body
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(code === 'offline' ? OFFLINE : (MESSAGES[code] ?? '미리 알림을 읽지 못했습니다'))
}

export const getTasks = async (): Promise<Task[]> => (await call('./api/tasks')).tasks
export const completeTask = (id: string) => call('./api/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
const JSON_HEADERS = { 'Content-Type': 'application/json' }
export const warmSpeech = () => call('./api/warm', { method: 'POST', headers: JSON_HEADERS, body: '{}' })
export const hearSpeech = async (pcm: Uint8Array<ArrayBuffer>): Promise<string> => {
  try {
    return (await call('./api/hear', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: pcm }, HEAR_MS)).text
  } catch (e) {
    throw (e as Error).message === OFFLINE ? new Error('답이 없습니다. 처음이면 잠시 뒤 다시') : e
  }
}
export const addTask = async (title: string): Promise<string> => {
  try {
    return (await call('./api/add', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ title }) })).id
  } catch {
    throw new Error('저장 확인 실패. 목록을 봐 주세요')
  }
}

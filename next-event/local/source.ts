// 캘린더 주소를 이 컴퓨터에 두고, 그 주소에서 일정을 읽어 온다. 주소는 비밀번호처럼 다룬다.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Agenda } from '../src/events.ts'
import { eventsIn } from './calendar.ts'

const DAYS = 7
/** 다시 읽기까지의 시간. 실패했거나 새로 고침을 눌렀으면 더 빨리 읽는다 */
const KEEP_MS = 5 * 60_000
const SOON_MS = 30_000
const SIZE_MAX = 30_000_000
export const BAD_URL = 'https로 시작하는 캘린더 주소를 넣어 주세요'
export const CANNOT_READ = '캘린더를 읽지 못했습니다'
export const TOO_BIG = '캘린더가 너무 큽니다'

export async function download(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok || !response.url.startsWith('https:') || !response.body) throw new Error(String(response.status))
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    if ((size += chunk.length) > SIZE_MAX) throw new RangeError(TOO_BIG)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function normalize(raw: string): string | null {
  const url = raw.trim().replace(/^webcals?:/i, 'https:')
  return URL.canParse(url) && new URL(url).protocol === 'https:' ? url : null
}

type Options = {
  file: string
  /** 환경변수로 준 주소. 있으면 파일에 저장하지 않는다 */
  fixed?: string
  read?: (url: string) => Promise<string>
  now?: () => number
}

export function createSource({ file, fixed, read = download, now = Date.now }: Options) {
  let url = fixed ? normalize(fixed) : null
  if (fixed && !url) throw new Error(BAD_URL)
  if (!url) {
    try { url = normalize(readFileSync(file, 'utf8')) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  let ics = ''
  let at = 0
  let asked = -Infinity
  let error = ''
  let loading: Promise<void> | null = null

  const window = () => [now(), new Date(now()).setHours(0, 0, 0, 0) + (DAYS + 1) * 24 * 3600_000] as const
  async function load(from: string) {
    asked = now()
    try {
      const text = await read(from)
      eventsIn(text, ...window())
      if (from !== url) return
      ics = text
      at = now()
      error = ''
    } catch {
      // 주소가 섞일 수 있으므로 원래 오류는 남기지 않는다.
      if (from === url) error = CANNOT_READ
    }
  }

  return {
    async agenda(fresh = false): Promise<Agenda> {
      if (url) {
        const wait = fresh || error ? SOON_MS : KEEP_MS
        if (!loading && now() - asked >= wait) loading = load(url).finally(() => { loading = null })
        await loading
      }
      // 지금 시각을 기준으로 다시 뽑아야 반복 일정이 날이 바뀌어도 이어진다.
      return { connected: !!url, at, events: ics ? eventsIn(ics, ...window()) : [], error }
    },
    /** 읽어 보고 캘린더가 맞을 때만 저장한다. 안 되면 까닭을 돌려준다 */
    async connect(raw: string): Promise<string> {
      const next = normalize(raw)
      if (!next) return BAD_URL
      let text: string
      try {
        text = await read(next)
        eventsIn(text, ...window())
      } catch (e) {
        return e instanceof RangeError && e.message === TOO_BIG ? TOO_BIG : CANNOT_READ
      }
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      rmSync(file, { force: true })
      writeFileSync(file, next, { mode: 0o600 })
      url = next
      ics = text
      at = asked = now()
      error = ''
      return ''
    },
    disconnect() {
      rmSync(file, { force: true })
      url = null
      ics = error = ''
      at = 0
      asked = -Infinity
    },
  }
}

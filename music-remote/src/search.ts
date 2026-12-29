// 가사 파일이 없는 곡은 LRCLIB(https://lrclib.net)에서 찾는다. 가입과 키가 없고, 보내는 것은 곡 이름뿐이다.
// 엉뚱한 가사가 붙지 않게 제목이 같고 길이가 3초 안으로 맞는 것만 쓴다.
import { type Line, parseLrc } from './lyrics.ts'

const API = 'https://lrclib.net/api/search'
const CLOSE_SEC = 3

export type Found = { trackName?: string; duration?: number; syncedLyrics?: string | null }

/** 파일 이름에서 앞의 곡 번호와 괄호 속 설명을 뺀다 */
const clean = (name: string) => name.normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ')
  .replace(/^\s*\d{1,3}\s*[.)\-]?\s+/, '').replace(/[([【][^)\]】]*[)\]】]/g, ' ').replace(/\s+/g, ' ').trim()
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** '가수 - 제목'일 수도, '제목'일 수도 있다 */
export function queryOf(fileName: string): { q: string; titles: string[] } {
  const parts = clean(fileName).split(/\s+[-–—]\s+/).filter(Boolean)
  return { q: parts.join(' '), titles: [parts.join(' '), ...parts] }
}

/** 'Through the Night (밤편지)'처럼 괄호에 다른 제목이 있으면 그것도 제목이다 */
const namesOf = (track: string) => [clean(track), ...[...track.normalize('NFC').matchAll(/[([【]([^)\]】]+)[)\]】]/g)].map((m) => m[1])].map(bare)

export function pick(results: Found[], titles: string[], duration: number): Line[] | null {
  const wanted = new Set(titles.map(bare).filter(Boolean))
  const gap = (r: Found) => Math.abs((r.duration ?? Infinity) - duration)
  const fits = results.filter((r) => r.syncedLyrics && gap(r) <= CLOSE_SEC && namesOf(r.trackName ?? '').some((name) => wanted.has(name)))
  const best = fits.sort((a, b) => gap(a) - gap(b))[0]
  const lines = best ? parseLrc(best.syncedLyrics!) : []
  return lines.length ? lines : null
}

/** 맞는 것이 없으면 null, 서비스에 닿지 못하면 던진다 */
export async function findLyrics(fileName: string, duration: number, ask: typeof fetch = fetch): Promise<Line[] | null> {
  const { q, titles } = queryOf(fileName)
  if (!q) return null
  // '가수 - 제목'으로 안 나오면 제목만으로 한 번 더 찾는다.
  for (const query of new Set([q, titles.at(-1)!])) {
    const response = await ask(`${API}?q=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!response.ok) throw new Error(`LRCLIB ${response.status}`)
    const lines = pick(await response.json(), titles, duration)
    if (lines) return lines
  }
  return null
}

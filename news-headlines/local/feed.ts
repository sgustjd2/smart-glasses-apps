// 구글 뉴스의 공개 피드(RSS)에서 제목, 언론사, 시각만 읽는다. 키나 계정이 없고, 개인의 비상업 용도로만 허용된다.
import type { Headline, News } from '../src/news.ts'

export const FEED = 'https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko'
const COUNT = 10
/** 다시 받기까지의 시간 */
const KEEP_MS = 60_000
const SOON_MS = 30_000
const SIZE_MAX = 3_000_000

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (text: string) => text.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
    if (name[0] !== '#') return ENTITIES[name] ?? all
    const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  }).trim()

export function parseFeed(xml: string): Headline[] {
  const found: Headline[] = []
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const field = (name: string) => decode(item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? '')
    const press = field('source')
    const full = field('title')
    // 제목 끝에 ' - 언론사'가 붙어 온다.
    const title = press && full.endsWith(` - ${press}`) ? full.slice(0, -press.length - 3).trim() : full
    const at = Date.parse(field('pubDate'))
    if (title && Number.isFinite(at)) found.push({ id: field('guid') || title, title, press, at })
    if (found.length === COUNT) break
  }
  return found
}

export async function download(url = FEED): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok || !response.body) throw new Error(String(response.status))
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    if ((size += chunk.length) > SIZE_MAX) throw new RangeError('피드가 너무 큼')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** 여러 곳에서 물어도 1분에 한 번만 받는다. 받지 못하면 이전 것을 old로 돌려준다 */
export function createFeed(read = download, now = Date.now) {
  let kept: News = { at: 0, old: false, items: [] }
  let asked = -Infinity
  let loading: Promise<void> | null = null
  async function load() {
    asked = now()
    try {
      const items = parseFeed(await read())
      if (!items.length) throw new Error('기사가 없음')
      kept = { at: now(), old: false, items }
    } catch (error) {
      console.error('뉴스를 받지 못함', (error as Error).name)
      kept = { ...kept, old: kept.items.length > 0 }
    }
  }
  return async (): Promise<News> => {
    const wait = kept.old || !kept.items.length ? SOON_MS : KEEP_MS
    if (!loading && now() - asked >= wait) loading = load().finally(() => { loading = null })
    await loading
    return kept
  }
}

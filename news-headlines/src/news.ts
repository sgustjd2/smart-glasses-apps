// 뉴스 제목 목록을 안경과 폰에 띄울 글로 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { LINE_WIDTH } from './device.ts'
import { oneLine } from './text.ts'

export type Headline = { id: string; title: string; press: string; at: number }
/** at 서버가 받아 온 때. old면 새로 받지 못해 이전 것을 보여 주는 중 */
export type News = { at: number; old: boolean; items: Headline[] }

export const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

export function ago(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  return minutes < 1440 ? `${Math.floor(minutes / 60)}시간 전` : `${Math.floor(minutes / 1440)}일 전`
}

/** 안경 폭에 맞춰 줄을 나누고, 넘치면 마지막 줄을 …로 자른다 */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (getTextWidth(next) <= LINE_WIDTH) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    for (const c of word) {
      if (getTextWidth(line + c) > LINE_WIDTH) { lines.push(line); line = '' }
      line += c
    }
  }
  if (line) lines.push(line)
  const shown = lines.length > max ? [...lines.slice(0, max - 1), lines.slice(max - 1).join(' ')] : lines
  return shown.map(oneLine)
}

/** 보던 기사는 새로 받아도 그대로 두고, 목록에서 빠졌으면 첫 기사로 */
export const indexOf = (items: Headline[], id: string | null) => Math.max(0, items.findIndex((i) => i.id === id))

export function move(items: Headline[], id: string | null, by: number): string | null {
  if (!items.length) return null
  return items[(indexOf(items, id) + by + items.length) % items.length].id
}

export type GlassesView = { status: string; title: string; from: string; dots: string }

/** 몇 번째 기사인지 점으로 보여 준다 */
export const dots = (index: number, count: number) => Array.from({ length: count }, (_, i) => (i === index ? '●' : '○')).join(' ')

export function glassesView(news: News | undefined, id: string | null, now: number, problem: '' | 'offline' | 'paused'): GlassesView {
  if (!news?.items.length) {
    const why = problem === 'offline' ? '서버를 켰는지 확인해 주세요' : news ? '뉴스를 받지 못했습니다\n인터넷을 확인해 주세요' : '받는 중'
    return { status: problem === 'offline' ? '내 서버에 연결되지 않습니다' : '오늘 뉴스', title: why, from: ' ', dots: ' ' }
  }
  const index = indexOf(news.items, id)
  const item = news.items[index]
  // 새로 받지 못하는 동안에도 언제 받은 것인지는 보여 준다.
  const stamp = `${clock(news.at)} 기준`
  const status = problem === 'offline' ? `연결 안 됨 · ${stamp}` : problem === 'paused' ? `멈춤 · ${stamp} · 누르면 새로` : `뉴스 · ${stamp}${news.old ? ' · 이전 내용' : ''}`
  return { status, title: wrap(item.title, 3).join('\n'), from: oneLine([item.press, ago(item.at, now)].filter(Boolean).join(' · ')), dots: dots(index, news.items.length) }
}

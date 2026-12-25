// 붙여넣은 전시 안내 글을 전시물로 나누고, 약도에 찍은 자리를 기억한다.

/** no 글에 적힌 번호(없으면 차례), area 층이나 전시실. key는 자리를 기억할 때 쓴다 */
export type Exhibit = { key: string; no: string; title: string; area: string; text: string }
/** 평면도 왼쪽 위가 0, 오른쪽 아래가 1 */
export type Point = { x: number; y: number }
/** 약도의 크기와 선. lines는 선이 있는 칸을 1로 적은 것, 선이 없으면 빈 글 */
export type Plan = { w: number; h: number; lines: string }
export type AppState = { text: string; index: number; points: Record<string, Point>; plans: Record<string, Plan> }
export const EMPTY: AppState = { text: '', index: 0, points: {}, plans: {} }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (typeof v?.text !== 'string' || !v.points || !v.plans) throw new Error('저장된 내용을 읽을 수 없음')
  return { text: v.text, index: v.index || 0, points: v.points, plans: v.plans }
}

/** [2층], ## 3전시실, 지하 1층, 제2전시실 처럼 곳을 나누는 줄 */
function areaOf(line: string): string | null {
  const marked = line.match(/^(?:\[(.{1,30})\]|#+\s*(.{1,30}))$/)
  if (marked) return (marked[1] ?? marked[2]).trim()
  return /^(?:지하\s*)?B?\d+\s*층$|^제?\s*\d+\s*(?:전시실|전시관|관|실)(?:\s*[:\-·]?\s*.{0,20})?$/.test(line) ? line : null
}
/** '1. 달항아리', '2) 청자', '12번 금관', '① 토기' */
function numbered(line: string): { no: string; title: string } | null {
  const circled = line.match(/^([①-⑳])\s*(.+)$/)
  if (circled) return { no: String(circled[1].codePointAt(0)! - 0x245f), title: circled[2] }
  const m = line.match(/^(?:No\.?\s*)?(\d{1,3})\s*(?:[.)]|번[.:]?)\s*(?!\d)(.+)$/i)
  return m ? { no: String(Number(m[1])), title: m[2].trim() } : null
}

export function parseTour(raw: string): Exhibit[] {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim())
  const hasNumbers = lines.some((l) => numbered(l))
  const out: Exhibit[] = []
  const used = new Map<string, number>()
  let area = ''
  let now: Exhibit | null = null
  let blank = true
  for (const line of lines) {
    if (!line) { blank = true; continue }
    const place = areaOf(line)
    if (place !== null) { area = place; now = null; blank = true; continue }
    const head = numbered(line) ?? (!hasNumbers && blank ? { no: String(out.length + 1), title: line } : null)
    blank = false
    if (head) {
      // 이름이 같은 작품(무제 등)도 자리를 따로 기억한다.
      const name = `${area}|${head.title}`
      const count = (used.get(name) ?? 0) + 1
      used.set(name, count)
      now = { key: count > 1 ? `${name}|${count}` : name, no: head.no, title: head.title, area, text: '' }
      out.push(now)
    } else if (now) now.text += `${now.text ? '\n' : ''}${line}`
  }
  return out
}

/** 글을 고쳐 없어진 전시물의 자리와 없어진 층의 약도는 버린다 */
export function setText(s: AppState, text: string): AppState {
  const list = parseTour(text)
  const at = parseTour(s.text)[s.index]?.key
  const keys = new Set(list.map((x) => x.key))
  const areas = new Set(list.map((x) => x.area))
  const keep = <T>(all: Record<string, T>, has: Set<string>) => Object.fromEntries(Object.entries(all).filter(([k]) => has.has(k)))
  return { text, index: Math.max(0, list.findIndex((x) => x.key === at)), points: keep(s.points, keys), plans: keep(s.plans, areas) }
}

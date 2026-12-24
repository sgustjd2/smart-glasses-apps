// 안경의 대본 줄 배치. 지금 읽을 줄만 밝고, 밝은 줄이 아래로 내려간다.
import { BODY_LINES } from './device'

export interface Row {
  text: string
  bright: boolean
}

/**
 * 화면 맨 위에 둘 줄. 읽는 줄이 화면 안에 있으면 글을 움직이지 않는다.
 * 마지막 칸에 닿으면 그 줄을 맨 위로 올려, 다음에 읽을 줄이 늘 한 줄 이상 보이게 한다.
 */
export function pageTop(current: number, top: number, total: number): number {
  const last = top + BODY_LINES - 1
  const fits = current >= top && (current < last || (current === last && last === total - 1))
  return fits ? top : current
}

export function rowsOf(texts: string[], current: number, top: number): Row[] {
  return Array.from({ length: BODY_LINES }, (_, i) => ({ text: texts[top + i] ?? ' ', bright: top + i === current }))
}

/**
 * 다음에 갱신할 칸. 없으면 -1.
 * 읽을 줄을 먼저 밝히고, 그 줄이 겹쳐 보이는 옛 칸을 바로 지운 뒤, 나머지를 위에서부터 바꾼다.
 */
export function nextUpdate(shown: Row[], wanted: Row[]): number {
  const changed = wanted.flatMap((w, i) => (w.text !== shown[i].text || w.bright !== shown[i].bright ? [i] : []))
  const reading = wanted.find(w => w.bright)?.text
  return changed.find(i => wanted[i].bright) ?? changed.find(i => shown[i].text === reading) ?? changed[0] ?? -1
}

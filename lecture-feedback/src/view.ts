// 안경에 띄울 글을 만든다.
import { getAdvW, getTextWidth, measureTextWrap } from '@evenrealities/pretext'
import type { LinkState } from '../shared/link.ts'
import type { Counts, HostQuestion } from '../shared/protocol.ts'
import { LINE_WIDTH, QUESTION_LINES } from './device.ts'
import { type Nav, openQuestions } from './nav.ts'
import type { Layout, Pic } from './scene.ts'

export type Board = {
  /** 방이 없으면 null */
  code: string | null
  link: LinkState
  counts: Counts | null
  questions: HostQuestion[]
}

/** main은 항상 밝다. question 배치에서는 sub가 위, main이 그 아래 네 줄까지다 */
/** layout은 글 화면의 배치, scene은 그림을 쓰는 배치다 */
export type GlassesView = { layout: 'home' | 'question'; main: string; sub: string; subBright: boolean; scene?: Layout }

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu
/** 이모지에 붙는 조각. 앞뒤 글자를 띄우지 않고 뺀다 */
const EMOJI_PART = /[\p{Emoji_Modifier}\u200d\u20e3\ufe0e\ufe0f]/gu

/**
 * 이모지는 시뮬레이터에 보여도 안경에서는 빠질 수 있어 모두 뺀다. 그 밖에 글꼴에 없는 글자는 ?로 바꾼다.
 * 소리 없이 빼면 수식의 뜻이 달라질 수 있다.
 */
function drawable(text: string): string {
  return [...text.replace(EMOJI_PART, '').replace(EMOJI, ' ').replace(/[\p{Cf}\p{M}]/gu, '').replaceAll('`', "'")]
    .map((c) => (getAdvW(c.codePointAt(0)!) > 0 ? c : '?'))
    .join('').replace(/\s+/g, ' ').trim()
}

/** 상자를 넘으면 안경이 글을 스크롤해 밀기 조작과 섞인다. 반드시 줄 수 안에 넣는다 */
export function questionText(raw: string): string {
  const text = drawable(raw)
  if (!/[^?\s]/.test(text)) return '안경에 표시할 수 없는 질문입니다. 폰에서 확인하세요'
  const fits = (s: string) => {
    const { lineCount, lineWidths } = measureTextWrap(s, LINE_WIDTH)
    return lineCount <= QUESTION_LINES && lineWidths.every((w) => w <= LINE_WIDTH)
  }
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}

const home = (main: string, sub: string, subBright = false): GlassesView => ({ layout: 'home', main, sub, subBright })

export function summaryText(b: Board): string {
  return `어려워요 ${b.counts?.hard ?? 0} · 질문 ${openQuestions(b.questions).length}`
}

/** 두 반응의 수와 막대. 많은 쪽을 꽉 찬 막대로 본다 */
function countsPic(hard: number, ok: number): Pic {
  const most = Math.max(hard, ok, 1)
  const row = (name: string, n: number, y: number, color: string): Pic['ops'] => [
    ['text', name, 4, y + 24, 22, '#999'],
    ['run', 4, y + 66, [[`${n}`, 44, color]], 92],
    ['rect', 104, y + 30, 180, 34, '#666'],
    ...(n ? ([['rect', 104, y + 30, Math.max(12, Math.round((180 * n) / most)), 34, color, true]] as Pic['ops']) : []),
  ]
  return { x: 8, y: 66, w: 288, h: 144, ops: [...row('어려워요', hard, 0, '#fff'), ...row('이해했어요', ok, 74, '#999')] }
}

/** 왼쪽에 반응 막대, 오른쪽 테두리 상자에 남은 질문 수 */
function sceneOf(hard: number, ok: number, questions: number, lost: boolean): Layout {
  return {
    key: 'counts',
    boxes: [
      { x: 336, y: 102, w: 232, h: 72, text: `남은 질문\n${questions}개`, border: 2 },
      { x: 8, y: 236, w: 560, h: 35, text: lost ? '연결 끊김 · 마지막 값입니다' : ' ', color: 4 },
    ],
    pics: [countsPic(hard, ok)],
  }
}

export function glassesView(b: Board, nav: Nav): GlassesView {
  if (!b.code) return home('강의방이 없습니다', '폰에서 강의방을 여세요')
  if (b.link === 'ended') return home('강의방이 닫혔습니다', '폰에서 새로 열 수 있습니다')
  if (!b.counts) return home('연결하는 중입니다', `강의방 ${b.code}`)
  const lost = b.link !== 'online'
  if (nav.at === 'home') {
    const text = home(summaryText(b), lost ? '연결 끊김 · 마지막 값입니다' : `이해했어요 ${b.counts.ok}`, lost)
    return { ...text, scene: sceneOf(b.counts.hard, b.counts.ok, openQuestions(b.questions).length, lost) }
  }
  const list = openQuestions(b.questions)
  const index = list.findIndex((q) => q.id === nav.id)
  if (index < 0) {
    return { layout: 'question', main: '폰에서 정리한 질문입니다', sub: `남은 질문 ${list.length}`, subBright: false }
  }
  const main = questionText(list[index].text)
  if (nav.at === 'confirm') return { layout: 'question', main, sub: '답변 완료? 한 번 더 누르기', subBright: true }
  const place = `질문 ${index + 1}/${list.length}`
  return { layout: 'question', main, sub: lost ? `${place} · 연결 끊김` : place, subBright: lost }
}

export const fitsLine = (text: string) => getTextWidth(text) <= LINE_WIDTH

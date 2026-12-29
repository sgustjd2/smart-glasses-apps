// 안경에 띄울 글을 만든다.
import { getAdvW, getTextWidth } from '@evenrealities/pretext'
import type { LinkState } from '../shared/link.ts'
import type { Deck } from '../shared/protocol.ts'
import { LINE_WIDTH, NOTE_LINES } from './device.ts'

export type Board = {
  link: LinkState
  /** 노트북에서 아직 아무것도 받지 못했으면 undefined, 열린 발표가 없으면 null */
  deck: Deck | null | undefined
  leftMs: number | null
}
/** 위에서부터 상태, 노트, 다음 제목. 노트는 항상 밝다 */
export type GlassesView = { status: string; statusBright: boolean; note: string; next: string; bar?: string }

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu
const EMOJI_PART = /[\p{Emoji_Modifier}\u200d\u20e3\ufe0e\ufe0f]/gu

/** 이모지는 안경에서 빠질 수 있어 모두 뺀다. 그 밖에 글꼴에 없는 글자는 ?로 바꾼다 */
function drawable(line: string): string {
  return [...line.normalize('NFC').replace(EMOJI_PART, '').replace(EMOJI, ' ').replace(/[\p{Cf}\p{M}]/gu, '').replaceAll('`', "'")]
    .map((c) => (/\s/.test(c) ? ' ' : getAdvW(c.codePointAt(0)!) > 0 ? c : '?'))
    .join('').replace(/\s+/g, ' ').trim()
}

const fits = (text: string) => getTextWidth(text) <= LINE_WIDTH

function wrap(line: string): string[] {
  const out: string[] = []
  let now = ''
  for (const word of line.split(' ')) {
    const joined = now ? `${now} ${word}` : word
    if (fits(joined)) { now = joined; continue }
    if (now) out.push(now)
    now = ''
    // 한 낱말이 한 줄보다 길면 글자 단위로 자른다.
    for (const c of word) {
      if (now && !fits(now + c)) { out.push(now); now = '' }
      now += c
    }
  }
  if (now) out.push(now)
  return out
}

/** 상자를 넘으면 안경이 글을 스크롤해 밀기 조작과 섞인다. 반드시 줄 수 안에서 쪽을 나눈다 */
export function notePages(note: string): string[] {
  const lines = note.split(/\r\n?|[\n\v]/).flatMap((line) => wrap(drawable(line)))
  const pages: string[] = []
  for (let i = 0; i < lines.length; i += NOTE_LINES) pages.push(lines.slice(i, i + NOTE_LINES).join('\n'))
  return pages
}

export function oneLine(raw: string): string {
  const text = drawable(raw)
  if (fits(text)) return text
  const chars = [...text]
  while (chars.length && !fits(chars.join('') + '…')) chars.pop()
  return chars.join('').trimEnd() + '…'
}

/** 분 단위로만 바꾼다. 초가 계속 움직이면 눈이 끌린다 */
export function timeText(leftMs: number): string {
  if (leftMs >= 60_000) return `${Math.ceil(leftMs / 60_000)}분 남음`
  if (leftMs > 0) return '1분 안 남음'
  return leftMs > -60_000 ? '시간이 다 됐습니다' : `${Math.floor(-leftMs / 60_000)}분 지남`
}
/** 이만큼 남으면 상태 줄을 밝게 한다 */
const SOON_MS = 5 * 60_000

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 20); return '━'.repeat(n) + '─'.repeat(20 - n) }
/** 맨 위에 둘 슬라이드 진행 막대. 열린 발표가 없으면 비운다 */
export const slideBar = ({ deck }: Board): string => (deck ? barOf(deck.index, deck.total) : '')

/** page가 노트 쪽 수와 같으면 노트를 숨긴 상태다 */
export function glassesView({ link, deck, leftMs }: Board, page: number): GlassesView {
  const say = (status: string, note: string): GlassesView => ({ status, statusBright: false, note, next: ' ' })
  if (deck === undefined) return say('발표 리모컨', '노트북에 연결하는 중입니다')
  const lost = link !== 'online'
  if (!deck) return say(lost ? '연결 끊김' : '발표 리모컨', lost ? '노트북에 다시 연결하는 중입니다' : '노트북에서 PDF를 열거나\n슬라이드 쇼를 시작하세요')
  const pages = notePages(deck.note)
  const parts = [`${deck.index}/${deck.total}`]
  if (lost) parts.unshift('연결 끊김')
  if (leftMs !== null) parts.push(timeText(leftMs))
  if (pages.length > 1 && page < pages.length) parts.push(`노트 ${page + 1}/${pages.length}`)
  return {
    status: parts.join(' · '),
    statusBright: lost || (leftMs !== null && leftMs <= SOON_MS),
    note: pages.length ? pages[page] ?? ' ' : oneLine(deck.title) || ' ',
    next: deck.last ? '마지막 슬라이드' : deck.nextTitle ? oneLine(`다음: ${deck.nextTitle}`) : ' ',
  }
}

/** 누르면 노트의 다음 쪽, 끝까지 봤으면 숨김, 숨긴 상태면 처음. 노트가 없으면 그대로 */
export function turnNote(deck: Deck | null | undefined, page: number): number {
  const count = deck ? notePages(deck.note).length : 0
  return count ? (page + 1) % (count + 1) : 0
}

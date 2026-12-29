// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES, FOREIGN_LINES, KOREAN_LINES, LINE_WIDTH, MAIN_LINES } from './device.ts'
import type { SpeakEnd, State, Talk } from './flow.ts'
import type { Layout } from './scene.ts'
import { type Card, LANG_NAME } from './phrases.ts'

/** scene은 목록 화면을 왼쪽 목록과 오른쪽 상세로 나눈 배치. head는 제목이자 알림 줄. list는 한 줄씩 셋(main이 고른 것), card는 밝은 글(main)과 어두운 글(sub) */
export type GlassesView = { layout: 'list' | 'card'; head: string; main: string; sub: string; scene?: Layout }

/** 읽기가 끝난 뒤 제목 자리에 띄우는 안내. 쪽 번호까지 한 줄에 들어가야 한다. 폰에는 더 자세한 설명이 나온다 */
const RESULT: Record<SpeakEnd, string> = {
  done: '다 읽음 · 안 들리면 폰 음량과 무음 모드 확인',
  untested: "소리 안 남 · 폰에서 '소리 시험'을 누르세요",
  blocked: "소리 안 남 · 폰에서 '소리 시험'을 다시 누르세요",
  noVoice: '폰에 이 언어 음성이 없음 · 폰 화면 확인',
  failed: '읽지 못함 · 누르기 다시 읽기',
}

/** 줄 단위로 나눈다. 낱말 중간에서 끊지 않고, 띄어쓰기가 없는 일본어는 글자마다 끊는다 */
export function wrap(text: string, width = LINE_WIDTH): string[] {
  const lines: string[] = []
  let line = ''
  const units = text.replace(/\s+/g, ' ').trim()
    // 일본어 글자 하나(뒤따르는 부호는 함께) | 다른 글자의 낱말(뒤따르는 끊어 읽기 표시는 함께) | 빈칸
    .match(/[\u3040-\u30ff\u3400-\u9fff][、。！？ー]*|[^\s\u3040-\u30ff\u3400-\u9fff]+(?: \/(?= ))?|\s/g) ?? []
  const fits = (t: string) => getTextWidth(t) <= width
  for (const unit of units) {
    if (fits(line + unit)) {
      line += unit
      continue
    }
    if (line.trim()) lines.push(line.trim())
    line = ''
    // 한 줄보다 긴 낱말만 글자 단위로 끊는다
    for (const c of unit.trimStart()) {
      if (fits(line + c)) line += c
      else {
        lines.push(line)
        line = c
      }
    }
  }
  if (line.trim()) lines.push(line.trim())
  return lines
}

/** 밝은 글: 일본어는 한글 발음, 영어는 영어 문장 */
function partsOf(card: Card) {
  const main = card.lang === 'en' ? card.text : (card.pron ?? '발음 모름')
  return [
    { lines: wrap(main), size: MAIN_LINES },
    { lines: card.lang === 'en' ? [] : wrap(card.text), size: FOREIGN_LINES },
    { lines: wrap(card.ko), size: KOREAN_LINES },
  ]
}

export const pagesOf = (card: Card) =>
  Math.max(1, ...partsOf(card).map(({ lines, size }) => Math.ceil(lines.length / size)))

export const talkPages = (talk: Talk) => talk.said ? pagesOf(talk.said)
  : Math.max(1, Math.ceil(wrap(talk.heard).length / MAIN_LINES))

/** 짧은 쪽은 마지막 내용을 계속 보여 준다 */
function pageText({ lines, size }: { lines: string[]; size: number }, page: number): string {
  const last = Math.max(0, Math.ceil(lines.length / size) - 1)
  const from = Math.min(page, last) * size
  return lines.slice(from, from + size).join('\n')
}

function shorten(text: string, width = LINE_WIDTH): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (getTextWidth(one) <= width) return one
  const chars = [...one]
  while (chars.length && getTextWidth(chars.join('') + '…') > width) chars.pop()
  return chars.join('').trimEnd() + '…'
}

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

/** 고른 항목은 밝은 줄에, 다음 두 항목은 어두운 줄에 둔다 */
const listing = (head: string, items: string[], index: number): GlassesView => ({
  layout: 'list',
  head,
  main: shorten(`> ${items[index]}`),
  sub: items.slice(index + 1, index + BODY_LINES).map((item) => INDENT + shorten(`> ${item}`).slice(2)).join('\n') || ' ',
})

/** 상자 폭에 맞춰 max줄까지. 넘치면 마지막 줄을 …로 줄인다 */
function clip(text: string, width: number, max: number): string {
  const lines = wrap(text, width)
  if (lines.length <= max) return lines.join('\n') || ' '
  return [...lines.slice(0, max - 1), shorten(lines.slice(max - 1).join(' '), width)].join('\n')
}

/** 왼쪽에 목록, 오른쪽 테두리 상자에 고른 것, 그 아래에 자세한 글 */
function split(head: string, items: string[], index: number, card: string, detail: string): Layout {
  const first = Math.max(0, Math.min(index - 2, items.length - 6))
  const list = items.slice(first, first + 6).map((item, i) => {
    const line = shorten(`> ${item}`, 212)
    return first + i === index ? line : INDENT + line.slice(2)
  }).join('\n')
  return {
    key: 'split',
    boxes: [
      { x: 8, y: 6, w: 560, h: 35, text: head, color: 2 },
      { x: 8, y: 52, w: 220, h: 170, text: list, color: 2 },
      { x: 236, y: 52, w: 332, h: 72, text: card, border: 1 },
      { x: 240, y: 136, w: 328, h: 89, text: detail },
    ],
  }
}

/** 알릴 것을 앞에 두고 쪽 번호를 붙인다. 알릴 것이 없으면 화면 이름을 쓴다 */
const headline = (name: string, notice: string, page: number, pages: number) =>
  [notice || name, pages > 1 ? `${page + 1}/${pages}쪽` : ''].filter(Boolean).join(' · ')

export function glassesView(s: State, lang: Card['lang']): GlassesView {
  const { screen } = s
  const layout = screen.name === 'menu' || screen.name === 'list' ? 'list' : 'card'
  if (s.hidden) return { layout, head: ' ', main: ' ', sub: ' ' }
  switch (screen.name) {
    case 'menu': {
      const head = `내 말 통역 · ${LANG_NAME[lang]}`
      const names = [...(s.talk ? ['대화하기'] : []), ...s.groups.map((g) => `${g.name} ${g.phrases.length}개`)]
      if (!names.length) return { layout, head, main: '저장된 문장이 없습니다', sub: '폰에서 문장을 추가하세요' }
      const group = s.groups[screen.index - (s.talk ? 1 : 0)]
      const scene = split(head, [...(s.talk ? ['대화하기'] : []), ...s.groups.map((g) => g.name)], screen.index,
        group ? `${shorten(group.name, 316)}\n${group.phrases.length}개 문장` : '대화하기\n누르면 듣기 시작',
        group ? group.phrases.slice(0, 3).map((p) => shorten(p.ko, 316)).join('\n') || ' ' : '상대 말을 듣고\n한국어로 보여 줍니다')
      return { ...listing(head, names, screen.index), scene }
    }
    case 'talk':
      return talkView(screen)
    case 'list': {
      const { name, phrases } = s.groups[screen.group]
      const head = `${name} ${screen.index + 1}/${phrases.length}`
      const items = phrases.map((p) => p.ko)
      const picked = phrases[screen.index]
      // 일본어는 읽는 법(한글 발음)을, 영어는 영어 문장을 밝게 보여 준다.
      const scene = picked && split(head, items, screen.index, clip(picked.ko, 316, 2),
        clip(picked.lang === 'en' ? picked.text : (picked.pron ?? '발음 모름'), 316, 3))
      return { ...listing(head, items, screen.index), scene }
    }
    case 'card': {
      const { card, page, sound, result } = screen
      const [main, foreign, korean] = partsOf(card)
      const notice = sound === 'arming' ? '곧 읽습니다 · 밀기 취소'
        : sound === 'starting' ? '폰에 요청함 · 누르기 취소'
        : sound === 'on' ? '읽는 중 · 누르기 멈춤'
          : result ? RESULT[result] : ''
      return {
        layout,
        head: headline('저장된 문장', notice, page, pagesOf(card)),
        main: pageText(main, page),
        sub: [pageText(foreign, page), pageText(korean, page)].filter(Boolean).join('\n'),
      }
    }
  }
}

function talkView(talk: Talk): GlassesView {
  const { phase, heard, said, failed, page } = talk
  const pages = talkPages(talk)
  const partner = { lines: wrap(heard), size: MAIN_LINES }
  const card = (head: string, main: string, sub: string): GlassesView => ({ layout: 'card', head, main, sub })
  if (phase === 'answer') {
    if (!said) {
      return card('누르면 다시 듣기',
        failed === 'server' ? '옮기지 못했습니다' : '말을 알아듣지 못했습니다',
        failed === 'server' ? '컴퓨터와 연결을 확인하세요' : '마이크 가까이에서 다시 말해 주세요')
    }
    const [main, foreign, korean] = partsOf(said)
    return card(headline('읽어 보세요', '', page, pages), pageText(main, page),
      [pageText(foreign, page), pageText(korean, page)].filter(Boolean).join('\n'))
  }
  return card(
    phase === 'listening' ? headline('듣는 중 · 누르고 말하기', '', page, pages)
      : phase === 'speaking' ? '● 말하세요 · 누르면 끝' : '바꾸는 중…',
    heard ? pageText(partner, page) : failed === 'server' ? '상대 말을 옮기지 못했습니다' : ' ',
    ' ',
  )
}

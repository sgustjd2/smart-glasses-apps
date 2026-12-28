// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { FOREIGN_LINES, KOREAN_LINES, LINE_WIDTH, MAIN_LINES, SUB_LINES } from './device.ts'
import type { SpeakEnd, State, Talk } from './flow.ts'
import { type Card, LANG_NAME } from './phrases.ts'

export type GlassesView = { head: string; main: string; sub: string; hint: string }

/** 읽기가 끝난 뒤의 안내. 한 줄에 들어가야 한다. 폰에는 더 자세한 설명이 나온다 */
const RESULT: Record<SpeakEnd, string> = {
  done: '다 읽음 · 안 들리면 폰 음량과 무음 모드 확인',
  untested: "소리 안 남 · 폰에서 '소리 시험'을 누르세요",
  blocked: "소리 안 남 · 폰에서 '소리 시험'을 다시 누르세요",
  noVoice: '폰에 이 언어 음성이 없음 · 폰 화면 확인',
  failed: '읽지 못함 · 누르기 다시 읽기',
}

/** 줄 단위로 나눈다. 낱말 중간에서 끊지 않고, 띄어쓰기가 없는 일본어는 글자마다 끊는다 */
export function wrap(text: string): string[] {
  const lines: string[] = []
  let line = ''
  const units = text.replace(/\s+/g, ' ').trim()
    // 일본어 글자 하나(뒤따르는 부호는 함께) | 다른 글자의 낱말(뒤따르는 끊어 읽기 표시는 함께) | 빈칸
    .match(/[\u3040-\u30ff\u3400-\u9fff][、。！？ー]*|[^\s\u3040-\u30ff\u3400-\u9fff]+(?: \/(?= ))?|\s/g) ?? []
  const fits = (t: string) => getTextWidth(t) <= LINE_WIDTH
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

function shorten(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (getTextWidth(one) <= LINE_WIDTH) return one
  const chars = [...one]
  while (chars.length && getTextWidth(chars.join('') + '…') > LINE_WIDTH) chars.pop()
  return chars.join('').trimEnd() + '…'
}

/** 고른 항목은 밝은 자리에, 다음 항목들은 어두운 자리에 둔다 */
const listing = (items: string[], index: number) => ({
  main: shorten(`> ${items[index]}`),
  sub: items.slice(index + 1, index + 1 + SUB_LINES).map(shorten).join('\n') || ' ',
})

export function glassesView(s: State, lang: Card['lang']): GlassesView {
  if (s.hidden) return { head: ' ', main: ' ', sub: ' ', hint: ' ' }
  const { screen } = s
  switch (screen.name) {
    case 'menu': {
      const head = `내 말 통역 · ${LANG_NAME[lang]}`
      const names = [...(s.talk ? ['대화하기'] : []), ...s.groups.map((g) => `${g.name} ${g.phrases.length}개`)]
      if (!names.length) return { head, main: '저장된 문장이 없습니다', sub: '폰에서 문장을 추가하세요', hint: '두 번 누르기 종료' }
      return {
        head,
        ...listing(names, screen.index),
        hint: '누르기 선택 · 밀기 이동 · 두 번 종료',
      }
    }
    case 'talk':
      return talkView(screen)
    case 'list': {
      const { name, phrases } = s.groups[screen.group]
      return {
        head: `${name} ${screen.index + 1}/${phrases.length}`,
        ...listing(phrases.map((p) => p.ko), screen.index),
        hint: '누르기 보기 · 밀기 이동 · 두 번 뒤로',
      }
    }
    case 'card': {
      const { card, page, sound, result } = screen
      const [main, foreign, korean] = partsOf(card)
      const pages = pagesOf(card)
      const turnPage = pages > 1 ? ' · 밀기 넘기기' : ''
      return {
        head: pages > 1 ? `저장된 문장 · ${page + 1}/${pages}쪽` : '저장된 문장',
        main: pageText(main, page),
        sub: [pageText(foreign, page), pageText(korean, page)].filter(Boolean).join('\n'),
        hint: sound === 'arming' ? '곧 읽습니다 · 밀기 취소'
          : sound === 'starting' ? '폰에 요청함 · 누르기 취소'
          : sound === 'on' ? `읽는 중 · 누르기 멈춤${turnPage}`
            : result ? RESULT[result]
              : `누르기 폰이 읽기${turnPage} · 두 번 뒤로`,
      }
    }
  }
}

function talkView(talk: Talk): GlassesView {
  const { phase, heard, said, failed, page } = talk
  const pages = talkPages(talk)
  const turnPage = pages > 1 ? ' · 밀기 넘기기' : ''
  const partner = { lines: wrap(heard), size: MAIN_LINES }
  if (phase === 'answer') {
    if (!said) {
      return {
        head: '대화하기',
        main: failed === 'server' ? '옮기지 못했습니다' : '말을 알아듣지 못했습니다',
        sub: failed === 'server' ? '컴퓨터와 연결을 확인하세요' : '마이크 가까이에서 다시 말해 주세요',
        hint: '누르기 다시 듣기 · 두 번 뒤로',
      }
    }
    const [main, foreign, korean] = partsOf(said)
    return {
      head: pages > 1 ? `읽어 보세요 · ${page + 1}/${pages}쪽` : '읽어 보세요',
      main: pageText(main, page),
      sub: [pageText(foreign, page), pageText(korean, page)].filter(Boolean).join('\n'),
      hint: `누르기 다시 듣기${turnPage} · 두 번 뒤로`,
    }
  }
  return {
    head: phase === 'listening' ? `듣는 중 · 누르고 말하기${turnPage}`
      : phase === 'speaking' ? '● 말하세요 · 누르면 끝' : '바꾸는 중…',
    main: heard ? pageText(partner, page) : failed === 'server' ? '상대 말을 옮기지 못했습니다' : ' ',
    sub: ' ',
    hint: phase === 'listening' ? '누르기 내가 말하기 · 두 번 뒤로' : '두 번 누르기 취소',
  }
}

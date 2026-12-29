// 안경에 띄울 글을 만든다. 제목 한 줄, 본문 세 줄.
import { getTextWidth } from '@evenrealities/pretext'
import type { Problem } from './api.ts'
import { BODY_LINES, LINE_WIDTH } from './device.ts'
import type { Power } from './protocol.ts'
import type { Layout } from './scene.ts'
import { type AppState, find, isOld, type Item, REFRESH } from './state.ts'

/** focus는 밝게 보일 본문 줄. 없으면 모두 밝게 */
export type GlassesView = { title: string; body: string; focus?: number; layout?: Layout }

const WORDS: Record<Power, { state: string; act: string; ask: string; doing: string; failed: string; unknown: string }> = {
  on: { state: '켜짐', act: '켜기', ask: '켤까요?', doing: '켜는 중입니다', failed: '켜지 못했습니다', unknown: '켜졌는지 모릅니다' },
  off: { state: '꺼짐', act: '끄기', ask: '끌까요?', doing: '끄는 중입니다', failed: '끄지 못했습니다', unknown: '꺼졌는지 모릅니다' },
}

const PROBLEMS: Record<Problem, { short: string; long: string[] }> = {
  unreachable: { short: '서버 연결 안 됨', long: ['서버에 연결할 수 없습니다', '서버가 켜져 있는지 확인하세요'] },
  'app-key': { short: '비밀값 틀림', long: ['접속 비밀값이 맞지 않습니다', '폰에서 다시 넣어 주세요'] },
  'lg-auth': { short: 'LG 토큰 확인', long: ['LG 토큰을 쓸 수 없습니다', '서버의 토큰을 확인하세요'] },
  'lg-limit': { short: 'LG 호출 한도', long: ['LG 호출 한도를 넘었습니다', '10분쯤 뒤에 다시 시도하세요'] },
  'lg-down': { short: 'LG 연결 안 됨', long: ['LG 서버에서 읽지 못했습니다', '잠시 뒤 다시 시도하세요'] },
}

function fit(text: string, width = LINE_WIDTH): string {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(chars.join('') + '…') > width) chars.pop()
  return chars.join('') + '…'
}

const page = (title: string, lines: string[], focus?: number): GlassesView =>
  ({ title: fit(title), body: lines.map((l) => fit(l)).join('\n'), focus })

/** 고르지 않은 줄을 '> '만큼 들여 글머리를 맞춘다 */
const INDENT = ' '.repeat(Math.round(getTextWidth('> ') / getTextWidth(' ')))

function ago(a: Item, now: number): string {
  const minutes = Math.floor((now - (a.readAt ?? now)) / 60_000)
  if (minutes < 1) return '방금 전'
  return minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`
}

const statusOf = (a: Item) => [a.power && WORDS[a.power].state, a.summary].filter(Boolean).join(' · ') || '상태 모름'

function rowText(s: AppState, a: Item, now: number): string {
  if (a.link === 'offline') return '연결 끊김'
  if (a.readAt === null) return '상태 모름'
  if (!isOld(s, a, now)) return statusOf(a)
  return `${a.power ? WORDS[a.power].state : statusOf(a)} · ${ago(a, now)} 값`
}

function row(s: AppState, a: Item, now: number): string {
  const head = s.selected === a.id ? '> ' : INDENT
  const tail = ` · ${fit(rowText(s, a, now), LINE_WIDTH / 2)}`
  return head + fit(a.name, LINE_WIDTH - getTextWidth(head + tail)) + tail
}

/** 한 번에 보여 주는 목록 */
const LIST = 4
/** 왼쪽에 가전 목록, 오른쪽에 고른 가전의 상태. 그림은 늦게 바뀌어 옛 상태가 남을 수 있으므로 글만 쓴다 */
function listScene(s: AppState, title: string, now: number): Layout {
  const appliances = s.appliances!
  const found = appliances.findIndex((a) => a.id === s.selected)
  const cursor = found < 0 ? appliances.length : found
  /** 상태와 '언제 값인지'. 오래된 값이 지금 값으로 보이지 않게 뒤의 것은 자르지 않는다 */
  const partsOf = (a: Item): [string, string] => (a.link === 'offline' || a.readAt === null || !isOld(s, a, now)
    ? [a.link !== 'offline' && a.readAt !== null && a.power ? WORDS[a.power].state : rowText(s, a, now), '']
    : [a.power ? WORDS[a.power].state : statusOf(a), `${ago(a, now)} 값`])
  const rows: [string, string, string][] = [...appliances.map((a): [string, string, string] => [a.name, ...partsOf(a)]), ['새로고침', '', '']]
  const first = Math.max(0, Math.min(cursor - 1, rows.length - LIST))
  const list = rows.slice(first, first + LIST).map(([name, state, age], n) => {
    const head = first + n === cursor ? '> ' : INDENT
    const end = age ? ` · ${age}` : ''
    const tail = state ? ` · ${fit(state, 230 - getTextWidth(end))}${end}` : ''
    return head + fit(name, 326 - getTextWidth(head + tail)) + tail
  })
  const a = appliances[found]
  // 끊겼거나 읽은 적이 없으면 켜짐·꺼짐을 적지 않는다. 언제 값인지는 아랫줄 맨 앞에 적는다.
  const [state, age] = a ? partsOf(a) : ['', '']
  const known = !!a && a.link !== 'offline' && a.readAt !== null
  const word = !a ? '누르면 다시 읽기' : !known ? state : a.power ? WORDS[a.power].state : statusOf(a)
  const detail = [fit(a ? a.name : '새로고침', 202), fit(word, 202)]
  // 켜짐·꺼짐이 없는 가전은 요약이 위에 이미 있다.
  const note = [age, known && a.power ? a.summary : ''].filter(Boolean).join(' · ') || ' '
  return {
    key: 'list',
    boxes: [
      { x: 4, y: 44, w: 340, h: 240, text: list.join('\n\n'), border: 1 },
      { x: 8, y: 4, w: 560, h: 35, text: fit(title, 548), color: 2 },
      { x: 350, y: 48, w: 222, h: 72, text: detail.join('\n'), border: 1 },
      { x: 350, y: 132, w: 222, h: 35, text: fit(note, 210), color: 2 },
    ],
  }
}

/** 확인: 가전과 질문을 한 상자에, 두 선택지를 한 상자에 담아 고른 것이 늘 하나만 보이게 한다 */
function confirmScene(key: string, title: string, lines: string[]): Layout {
  return {
    key,
    boxes: [
      { x: 8, y: 52, w: 560, h: 72, text: lines[0], border: 3 },
      { x: 8, y: 4, w: 560, h: 35, text: title, color: 2 },
      { x: 8, y: 148, w: 560, h: 72, text: lines[1], border: 1 },
    ],
  }
}

function listView(s: AppState, now: number): GlassesView {
  if (!s.configured) return page('가전 리모컨', ['폰에서 서버 주소와', '접속 비밀값을 넣어 주세요'])
  const { appliances } = s
  if (!appliances) {
    if (s.loading || !s.problem) return page('가전 리모컨', ['가전 상태를 읽는 중입니다'])
    return page('가전 리모컨', [...PROBLEMS[s.problem].long, '누르면 다시 시도'], 0)
  }
  const at = appliances.findIndex((a) => a.id === s.selected)
  const count = at < 0 ? `가전 ${appliances.length}개` : `가전 ${at + 1}/${appliances.length}`
  const note = s.loading ? '읽는 중' : s.problem && PROBLEMS[s.problem].short
  const title = note ? `${count} · ${note}` : count
  if (!appliances.length) return page(title, ['등록된 가전이 없습니다', 'LG ThinQ 앱에서 추가하세요', '누르면 다시 읽기'], 0)
  const rows = [...appliances.map((a) => row(s, a, now)), `${s.selected === REFRESH ? '> ' : INDENT}새로고침`]
  const cursor = at < 0 ? rows.length - 1 : at
  const top = Math.max(0, Math.min(cursor - 1, rows.length - BODY_LINES))
  return { ...page(title, rows.slice(top, top + BODY_LINES), cursor - top), layout: listScene(s, title, now) }
}

export function glassesView(s: AppState, now: number): GlassesView {
  if (s.hidden) return { title: ' ', body: ' ' }
  const { screen } = s
  if (screen.name === 'list') return listView(s, now)
  const a = find(s, screen.id)
  if (!a) return page('가전 리모컨', ['목록에서 사라진 가전입니다', '누르면 목록으로'], 0)
  if (screen.name === 'detail') {
    if (a.link === 'offline') return page(a.name, ['연결 끊김', '가전의 전원과 와이파이를 확인하세요'], 0)
    if (!isOld(s, a, now)) {
      return page(a.name, [statusOf(a), a.actions.length ? `${WORDS[a.actions[0]].act}는 목록에서 고르세요` : '상태만 볼 수 있습니다'], 0)
    }
    const status = a.readAt === null ? '상태 모름' : `${statusOf(a)} · ${ago(a, now)}`
    return page(a.name, [status, s.loading ? '새로 읽는 중입니다' : '새 값을 읽지 못해 제어할 수 없습니다'], 0)
  }
  const words = WORDS[screen.action]
  if (screen.name === 'confirm') {
    const tail = ` · ${words.ask}`
    // 밝은 줄은 지금 고른 항목이다.
    const choices = [`${screen.yes ? INDENT : '> '}취소`, `${screen.yes ? '> ' : INDENT}${words.act}`]
    const view = page(`지금 ${statusOf(a)}`, [fit(a.name, LINE_WIDTH - getTextWidth(tail)) + tail, ...choices], screen.yes ? 2 : 1)
    return { ...view, layout: confirmScene(`confirm|${a.id}|${screen.action}`, view.title, [`${fit(a.name, 540)}\n${words.ask}`, choices.join('\n')]) }
  }
  if (screen.name === 'pending') return page(a.name, [words.doing, '확인될 때까지 기다려 주세요'], 0)
  if (screen.result === 'confirmed') return page(a.name, [screen.reason || `${words.state} 확인`])
  return page(a.name, [words[screen.result], ...(screen.reason ? [screen.reason] : [])])
}

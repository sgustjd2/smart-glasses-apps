// 안경에 띄울 글을 만든다.
import { type Log, type Message, type State, unread, visible } from './chat.ts'
import { MESSAGE_BOXES, MESSAGE_LINES } from './device.ts'
import { oneLine, wrap } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. boxes 글마다 한 상자(늘 MESSAGE_BOXES개, 빈 것은 ' '), count 화면에 나온 글의 수 */
export type GlassesView = { status: string; boxes: string[]; hint: string; hintBright: boolean; count: number }

const TROUBLE: Record<Exclude<State, 'live' | 'waiting'>, string> = {
  nochannel: '채널을 찾지 못했습니다\n폰에서 이름을 확인하세요',
  key: '컴퓨터에 넣은 유튜브 키를\n확인해야 합니다',
  quota: '오늘 받을 수 있는 횟수를\n다 썼습니다',
  upstream: '유튜브가 답하지 않습니다',
  offline: '내 컴퓨터에\n연결되지 않습니다',
}
const textOf = (m: Message) => wrap(`${m.paid ? `★ ${m.name} ${m.paid}` : m.name}: ${m.text}`.replace(/: $/, ''), MESSAGE_LINES).join('\n')

export function glassesView(who: string, log: Log, state: State | null, title: string): GlassesView {
  const boxes = (texts: string[]) => Array.from({ length: MESSAGE_BOXES }, (_, i) => texts[i] ?? ' ')
  const plain = (body: string): GlassesView => ({ status: '방송 채팅', boxes: boxes([body]), hint: ' ', hintBright: false, count: 0 })
  if (!who) return plain('폰에서 유튜브 채널을\n적어 주세요')
  // 아래가 가장 새 글이다.
  const shown = visible(log).slice(-MESSAGE_BOXES).map(textOf)
  const trouble = state && state !== 'live' && state !== 'waiting' ? TROUBLE[state] : ''
  if (!shown.length) {
    if (trouble) return plain(trouble)
    return state === 'live' ? { ...plain('아직 채팅이 없습니다'), status: oneLine(title) || '방송 중' }
      : plain(state ? '방송이 시작되기를\n기다리는 중입니다' : '방송을 찾는 중입니다')
  }
  const news = unread(log)
  const hint = trouble ? trouble.replace('\n', ' ')
    : log.end !== null ? `멈춤${news ? ` · 새 글 ${news}개` : ''} · 누르면 최신으로`
      : state === 'waiting' ? '방송이 끝났습니다' : ' '
  const empty = Array<string>(MESSAGE_BOXES - shown.length).fill(' ')
  return { status: oneLine(title) || '방송 중', boxes: boxes([...empty, ...shown]), hint, hintBright: !!trouble || log.end !== null, count: shown.length }
}

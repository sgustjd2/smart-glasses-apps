// 안경에서 무엇을 보고 있는지와 조작 규칙. SDK와 서버를 모른다.
import type { HostQuestion } from '../shared/protocol.ts'
import { CONFIRM_GUARD_MS, CONFIRM_TIMEOUT_MS, DOUBLE_TAP_MS } from './device.ts'
import type { Action } from './input.ts'

/** 보고 있는 질문은 순서가 아니라 번호로 기억한다. 새 질문이 와도 바뀌지 않는다 */
export type Nav =
  | { at: 'home' }
  | { at: 'question'; id: number }
  | { at: 'confirm'; id: number; since: number }

export const HOME: Nav = { at: 'home' }

export type Step = { nav: Nav; done?: number; exit?: true }

/** 안경에 보일 질문. 번호가 작은 것이 먼저 온 것이다 */
export const openQuestions = (all: HostQuestion[]) => all.filter((q) => !q.done && !q.hidden)

export function step(nav: Nav, action: Action, all: HostQuestion[], online: boolean, now: number): Step {
  const list = openQuestions(all)
  const show = (q: HostQuestion | undefined): Nav => (q ? { at: 'question', id: q.id } : HOME)

  if (nav.at === 'home') {
    if (action === 'exit') return { nav, exit: true }
    return { nav: action === 'tap' ? show(list[0]) : nav }
  }

  const { id } = nav
  if (nav.at === 'confirm') {
    if (action === 'refresh') return { nav }
    if (action !== 'tap') return { nav: { at: 'question', id } }
    if (now - nav.since < CONFIRM_GUARD_MS) return { nav }
    if (!online || !list.some((q) => q.id === id)) return { nav: { at: 'question', id } }
    const rest = list.filter((q) => q.id !== id)
    return { nav: show(rest.find((q) => q.id > id) ?? rest.at(-1)), done: id }
  }

  const here = list.find((q) => q.id === id)
  switch (action) {
    case 'exit':
      return { nav: HOME }
    case 'tap':
      return { nav: here && online ? { at: 'confirm', id, since: now } : nav }
    case 'next':
    case 'prev': {
      const other = action === 'next' ? list.find((q) => q.id > id) : list.findLast((q) => q.id < id)
      // 끝에서는 그대로 둔다. 보던 질문이 폰에서 치워졌으면 남은 것 중 가까운 것으로 간다.
      return { nav: other ? show(other) : here ? nav : show(action === 'next' ? list.at(-1) : list[0]) }
    }
    default:
      return { nav }
  }
}

/**
 * 두 번 누르기 앞에 한 번 누르기가 먼저 올 수도 있다. 그러면 요약에서 두 번 눌러도 질문만 열렸다 닫혀 종료할 수 없다.
 * 직전 누르기 전의 화면에서 두 번 누른 것으로 본다.
 */
export function createStepper() {
  let before: Nav = HOME
  let tappedAt = -Infinity
  return (nav: Nav, action: Action, all: HostQuestion[], online: boolean, now: number): Step => {
    const from = action === 'exit' && now - tappedAt < DOUBLE_TAP_MS ? before : nav
    if (action === 'tap') [before, tappedAt] = [nav, now]
    return step(from, action, all, online, now)
  }
}

/** 시간이 지나 저절로 바뀌는 것: 완료 확인 취소. 그 사이 폰에서 치운 질문의 확인도 취소한다 */
export function settle(nav: Nav, all: HostQuestion[], online: boolean, now: number): Nav {
  if (nav.at !== 'confirm') return nav
  const valid = online && now - nav.since < CONFIRM_TIMEOUT_MS && openQuestions(all).some((q) => q.id === nav.id)
  return valid ? nav : { at: 'question', id: nav.id }
}

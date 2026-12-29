// 강사 폰 화면. 질문은 항상 textContent로 넣어 HTML로 실행되지 않게 한다.
import type { HostCommand, HostQuestion } from '../shared/protocol.ts'
import { qrSvg } from '../shared/qr.ts'
import { openQuestions } from './nav.ts'
import { LAPTOP, STUDENT_URL } from './server-url.ts'
import type { Board } from './view.ts'

type Host = { open(): void; send(command: HostCommand): void }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text }

export function createPhone(host: Host) {
  const openButton = $<HTMLButtonElement>('open')
  const newRound = $<HTMLButtonElement>('new-round')
  const closeButton = $<HTMLButtonElement>('close')
  const rows = new Map<number, ReturnType<typeof createRow>>()
  let board: Board | null = null
  let shownCode = ''

  /** 되돌릴 수 없는 일은 두 번 눌러야 한다. 다른 곳을 누르면 풀린다 */
  function twoStep(button: HTMLButtonElement, ask: string, run: () => void) {
    const label = button.textContent
    const danger = button.classList.contains('btn-danger')
    let armed = false
    button.addEventListener('click', () => {
      if (armed) run()
      armed = !armed
      button.textContent = armed ? ask : label
      button.classList.toggle('btn-danger', danger || armed)
    })
    document.addEventListener('pointerdown', (event) => {
      if (event.target === button || !armed) return
      armed = false
      button.textContent = label
      button.classList.toggle('btn-danger', danger)
    })
  }

  function createRow(id: number) {
    const element = document.createElement('li')
    const text = document.createElement('p')
    const state = document.createElement('p')
    state.className = 'sub'
    const tools = document.createElement('div')
    tools.className = 'tools'
    const make = (label: string, className = 'btn') => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = className
      b.textContent = label
      tools.append(b)
      return b
    }
    let q: HostQuestion
    const done = make('답변 완료')
    const hide = make('가리기', 'btn btn-text')
    const remove = make('삭제', 'btn btn-text')
    done.addEventListener('click', () => host.send({ type: 'done', id, value: !q.done }))
    hide.addEventListener('click', () => host.send({ type: 'hide', id, value: !q.hidden }))
    twoStep(remove, '정말 삭제', () => host.send({ type: 'delete', id }))
    element.append(text, state, tools)
    return {
      element,
      update(next: HostQuestion, online: boolean) {
        q = next
        setText(text, q.text)
        setText(state, [q.hidden && '안경에서 가림', q.done && '답변 완료'].filter(Boolean).join(' · '))
        state.hidden = !q.hidden && !q.done
        setText(done, q.done ? '완료 취소' : '답변 완료')
        setText(hide, q.hidden ? '다시 보이기' : '가리기')
        for (const b of [done, hide, remove]) b.disabled = !online
      },
    }
  }

  /** 줄을 새로 만들지 않고 옮기기만 한다. 누르는 중에 버튼이 사라지지 않는다 */
  function drawList(list: HTMLElement, questions: HostQuestion[], online: boolean) {
    questions.forEach((q, i) => {
      let row = rows.get(q.id)
      if (!row) rows.set(q.id, (row = createRow(q.id)))
      row.update(q, online)
      if (list.children[i] !== row.element) list.insertBefore(row.element, list.children[i] ?? null)
    })
    while (list.children.length > questions.length) list.lastElementChild!.remove()
  }

  openButton.addEventListener('click', host.open)
  newRound.addEventListener('click', () => {
    if (board?.counts) host.send({ type: 'newRound', round: board.counts.round })
  })
  twoStep(closeButton, '한 번 더 누르면 모두 지우고 닫습니다', () => host.send({ type: 'close' }))
  $('app').hidden = false
  $('big-screen-help').textContent = LAPTOP
    ? '강의 노트북에는 QR이 저절로 크게 나옵니다. 다른 컴퓨터에 띄우려면 아래 주소를 열고 코드를 넣으세요.'
    : '강의실 화면에 크게 띄우려면 강의실 컴퓨터에서 아래 주소를 열고 코드를 넣으세요.'

  return {
    render(b: Board, info: { opening: boolean; problem: string; expiresAt: number }) {
      board = b
      const live = b.code !== null && b.link !== 'ended'
      const online = b.link === 'online'
      $('closed').hidden = live
      $('live').hidden = !live
      openButton.disabled = info.opening
      setText(openButton, info.opening ? '여는 중' : '강의방 열기')
      setText($('notice'), info.problem
        || (b.link === 'ended' ? '강의방이 닫혔습니다. 반응과 질문을 지웠습니다.'
          : !live ? ''
          : b.link === 'connecting' ? '강의방에 연결하고 있습니다.'
          : b.link === 'lost' ? '연결이 끊겨 다시 연결하고 있습니다. 아래는 마지막으로 받은 내용입니다.' : ''))
      if (!live) {
        rows.clear()
        shownCode = ''
        $('qr').replaceChildren()
        $('questions').replaceChildren()
        $('sorted-questions').replaceChildren()
        return
      }
      setText($('hard'), String(b.counts?.hard ?? '–'))
      setText($('ok'), String(b.counts?.ok ?? '–'))
      newRound.disabled = closeButton.disabled = !online

      const open = openQuestions(b.questions)
      const sorted = b.questions.filter((q) => q.done || q.hidden)
      setText($('question-count'), open.length ? `${open.length}개` : '')
      $('no-question').hidden = open.length > 0 || !b.counts
      drawList($('questions'), open, online)
      $('sorted').hidden = sorted.length === 0
      setText($('sorted-count'), `${sorted.length}개`)
      drawList($('sorted-questions'), sorted, online)
      for (const id of rows.keys()) if (!b.questions.some((q) => q.id === id)) rows.delete(id)

      if (shownCode !== b.code) {
        shownCode = b.code!
        setText($('code'), shownCode)
        $('qr').replaceChildren(qrSvg(`${STUDENT_URL}/#${shownCode}`, `강의방 ${shownCode}에 들어가는 QR`))
        setText($('big-screen'), `${STUDENT_URL.replace(/^https?:\/\//, '')}/qr`)
        const at = new Date(info.expiresAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
        setText($('expires'), `닫지 않으면 ${at}에 저절로 닫힙니다.`)
      }
    },
  }
}

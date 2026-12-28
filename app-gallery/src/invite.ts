// 앱 상세의 초대 요청
import { loginLink, send, twice } from './account.ts'
import { el } from './dom.ts'
import type { State } from './state.ts'

function form(app: string, again: () => void) {
  const email = el('input', { type: 'email', id: 'invite-email', required: true, maxLength: 254, autocomplete: 'email' })
  const submit = el('button', { type: 'submit', className: 'button' }, '초대 요청하기')
  const message = el('p', { role: 'alert', className: 'small' })
  const box = el(
    'form',
    {},
    el('div', { className: 'field' }, el('label', { htmlFor: email.id }, 'Even 앱에서 쓰는 이메일'), email),
    el('p', { className: 'small' }, '관리자만 보고, 초대를 보냈다고 표시하거나 요청을 취소하면 지웁니다.'),
    el('div', { className: 'actions' }, submit),
    message,
  )
  box.onsubmit = async (event) => {
    event.preventDefault()
    submit.disabled = true
    const { ok, error } = await send('POST', `invites/${app}`, { email: email.value })
    submit.disabled = false
    if (ok) return again()
    message.textContent = error ?? '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'
  }
  return box
}

/** box에 초대 요청 칸을 그린다. 요청하거나 취소하면 again으로 상태를 다시 받는다. */
export function drawInvite(box: HTMLElement, app: string, state: State | null, again: () => void) {
  const status = state?.invites[app]
  const cancel = (label: string) => el('div', { className: 'actions' }, twice(label, '한 번 더 누르면 지웁니다', () => send('DELETE', `invites/${app}`), again))
  const say = (text: string) => el('p', { role: 'status' }, text)
  const nodes: Node[] = [el('h3', {}, '초대 요청')]
  if (!state?.me) {
    nodes.push(state?.login ? loginLink('로그인하고 초대 요청하기', 'button second', '', '#install') : say('지금은 초대를 요청할 수 없습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  } else if (state.me.banned) {
    nodes.push(say('이용이 정지되어 초대를 요청할 수 없습니다.'), ...(status ? [cancel('요청 지우기')] : []))
  } else if (status === 'waiting') {
    nodes.push(say('요청했습니다. 관리자가 확인하면 초대 메일이 옵니다.'), cancel('요청 취소'))
  } else {
    if (status === 'sent') nodes.push(say('초대를 보냈다고 표시되었습니다. 메일이 안 왔으면 다시 요청하세요.'))
    if (status === 'returned') nodes.push(say('이 주소로는 초대하지 못했습니다. 주소를 확인하고 다시 요청하세요.'))
    nodes.push(form(app, again))
  }
  box.replaceChildren(...nodes)
}

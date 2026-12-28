import { connect, loginLink, read, send } from './account.ts'
import { $, el } from './dom.ts'
import { day, FEEDBACK_KINDS, type Feedback, type State } from './state.ts'

function item({ login, kind, body, at, reply, replied }: Feedback) {
  return el(
    'li',
    {},
    el('h3', {}, kind),
    el('p', { className: 'small' }, `${login} · ${day(at)}`),
    el('p', { className: 'said' }, body),
    replied ? el('p', { className: 'said answer' }, `답(${day(replied)}): ${reply}`) : el('p', { className: 'small' }, '아직 답이 없습니다.'),
  )
}

async function drawList(box: HTMLElement) {
  const items = await read<Feedback[]>('feedback')
  if (!items) return box.replaceChildren(el('p', { role: 'alert' }, '지금은 불러오지 못했습니다.'))
  box.replaceChildren(items.length ? el('ul', { className: 'rows' }, ...items.map(item)) : el('p', { className: 'empty' }, '아직 보낸 의견이 없습니다.'))
}

function form(list: HTMLElement) {
  const kind = el('select', { id: 'kind' }, ...FEEDBACK_KINDS.map((value) => el('option', { value }, value)))
  const text = el('textarea', { id: 'body', rows: 5, maxLength: 1000 })
  const submit = el('button', { type: 'submit', className: 'button' }, '의견 보내기')
  const message = el('p', { role: 'status', className: 'small' })
  const box = el(
    'form',
    { className: 'write' },
    el('div', { className: 'field' }, el('label', { htmlFor: kind.id }, '종류'), kind),
    el('div', { className: 'field' }, el('label', { htmlFor: text.id }, '내용'), text),
    el('div', { className: 'actions' }, submit),
    message,
  )
  box.onsubmit = async (event) => {
    event.preventDefault()
    if (!text.value.trim()) {
      message.textContent = '내용을 적어 주세요.'
      return text.focus()
    }
    submit.disabled = true
    const { ok, error } = await send('POST', 'feedback', { kind: kind.value, body: text.value })
    submit.disabled = false
    message.textContent = ok ? '보냈습니다. 답은 아래에 나옵니다.' : (error ?? '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
    if (!ok) return
    text.value = ''
    drawList(list)
  }
  return box
}

let shown: string | undefined
connect((state: State | null) => {
  const now = `${state?.me?.login} ${state?.me?.banned}`
  if (now === shown) return
  shown = now
  const box = $('#feedback')
  if (!state?.me) {
    const text = !state ? '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.' : '의견을 보내려면 로그인해 주세요. 답을 여기에서 볼 수 있습니다.'
    return box.replaceChildren(el('p', {}, text), ...(state ? [el('p', {}, loginLink('로그인하기', 'button'))] : []))
  }
  const list = el('div', {})
  box.replaceChildren(
    state.me.banned ? el('p', {}, '이용이 정지되어 의견을 보낼 수 없습니다.') : form(list),
    el('h2', {}, '내가 보낸 의견'),
    list,
  )
  drawList(list)
})

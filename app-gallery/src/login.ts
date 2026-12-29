import { connect, loginLink, send } from './account.ts'
import { $, el } from './dom.ts'
import { supported, usePasskey } from './passkey.ts'
import { proof } from './password.ts'
import type { Answer } from './account.ts'

/** 로그인한 뒤 돌아갈 곳. 같은 사이트의 화면만 된다. */
function back() {
  const value = new URLSearchParams(location.search).get('back') ?? './'
  const url = URL.canParse(value, location.origin) ? new URL(value, location.origin) : null
  return url && url.origin === location.origin && !url.pathname.startsWith('//') && !url.pathname.startsWith('/api/') && !/^\/login(\.html)?$/.test(url.pathname) ? url.pathname + url.search + url.hash : './'
}

const error = el('p', { role: 'alert' })

async function run(button: HTMLButtonElement, action: () => Promise<Answer>) {
  button.disabled = true
  error.textContent = ''
  const answer = await action()
  button.disabled = false
  if (answer.ok) return location.assign(back())
  error.textContent = answer.error ?? '하지 못했습니다. 잠시 뒤에 다시 해 주세요.'
}

/** 닉네임과 비밀번호가 먼저다. 처음 온 사람은 아래 단추로 계정 만들기로 바꾼다. */
function form(github: boolean) {
  let joining = false
  const name = el('input', { id: 'name', name: 'username', autocomplete: 'username', required: true })
  const word = el('input', { id: 'password', name: 'password', type: 'password', required: true, maxLength: 100 })
  const show = el('input', { id: 'show', type: 'checkbox' })
  show.onchange = () => (word.type = show.checked ? 'text' : 'password')
  const nameHint = el('span', { className: 'small' }, ' (리뷰와 함께 공개됩니다)')
  const wordHint = el('span', { className: 'small' }, ' (8자 이상)')
  const note = el('p', { className: 'small' }, '이메일을 받지 않아서 비밀번호를 잊으면 찾을 수 없습니다.')
  const submit = el('button', { className: 'button' }, '로그인')
  const swap = el('button', { type: 'button', className: 'plain' })
  const title = el('h2', {})
  const draw = () => {
    title.textContent = joining ? '계정 만들기' : '닉네임으로 로그인'
    submit.textContent = joining ? '계정 만들고 시작하기' : '로그인'
    swap.textContent = joining ? '계정이 있어요. 로그인하기' : '처음이에요. 계정 만들기'
    word.autocomplete = joining ? 'new-password' : 'current-password'
    // 로그인에는 길이를 따지지 않는다. 예전에 GitHub로 가입한 닉네임은 20자가 넘을 수 있다.
    if (joining) {
      name.minLength = 2
      name.maxLength = 20
      word.minLength = 8
    } else for (const [input, limit] of [[name, 'minlength'], [name, 'maxlength'], [word, 'minlength']] as const) input.removeAttribute(limit)
    nameHint.hidden = wordHint.hidden = note.hidden = !joining
    error.textContent = ''
  }
  swap.onclick = () => {
    joining = !joining
    draw()
  }
  const field = (id: string, label: string, hint: Node, input: Node) => el('div', { className: 'field' }, el('label', { htmlFor: id }, label, hint), input)
  const entry = el('form', {}, title, field('name', '닉네임', nameHint, name), field('password', '비밀번호', wordHint, word), el('label', { className: 'check' }, show, '비밀번호 보기'), note, error, el('div', { className: 'actions' }, submit, swap))
  entry.onsubmit = (event) => {
    event.preventDefault()
    run(submit, async () => send('POST', `password/${joining ? 'signup' : 'login'}`, { name: name.value, proof: await proof(name.value, word.value) }))
  }
  draw()
  const passkey = el('button', { type: 'button', className: 'plain' }, '패스키로 들어가기')
  passkey.onclick = () => run(passkey, usePasskey)
  const before =
    (supported() || github) &&
    el('div', {}, el('p', { className: 'small' }, '예전에 패스키나 GitHub로 가입했다면 그 방법으로 들어간 뒤, 내 활동의 계정 설정에서 비밀번호를 정하세요.'), el('div', { className: 'actions' }, ...(supported() ? [passkey] : []), ...(github ? [loginLink('GitHub로 들어가기', 'link', '', '', '/api/login', '/mine')] : [])))
  return [entry, ...(before ? [before] : [])]
}

let drawn = false
connect((state) => {
  const box = $('#login')
  if (state?.me) return box.replaceChildren(el('p', {}, `${state.me.login} 님으로 로그인했습니다.`), el('a', { className: 'button', href: back() }, '계속'))
  // 뒤늦게 다시 받아도 적던 닉네임은 지우지 않는다.
  if (drawn) return
  if (!state) return box.replaceChildren(el('p', {}, '지금은 로그인할 수 없습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  drawn = true
  box.replaceChildren(...form(state.login === 'github'))
})

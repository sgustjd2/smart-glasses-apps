import { connect, loginLink } from './account.ts'
import { $, el } from './dom.ts'
import { createPasskey, supported, usePasskey } from './passkey.ts'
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

function form(github: boolean) {
  const enter = el('button', { type: 'button', className: 'button' }, '패스키로 로그인')
  enter.onclick = () => run(enter, usePasskey)
  const name = el('input', { id: 'name', name: 'name', autocomplete: 'off', required: true, minLength: 2, maxLength: 20 })
  const create = el('button', { className: 'button second' }, '패스키로 계정 만들기')
  const signup = el('form', {}, el('h2', {}, '처음이라면'), el('div', { className: 'field' }, el('label', { htmlFor: 'name' }, '닉네임', el('span', { className: 'small' }, ' (리뷰와 함께 공개됩니다)')), name), create)
  signup.onsubmit = (event) => {
    event.preventDefault()
    run(create, () => createPasskey(name.value))
  }
  return [
    el('p', {}, '비밀번호 없이 지문, 얼굴, 화면 잠금으로 확인합니다.'),
    enter,
    error,
    signup,
    ...(github ? [el('p', { className: 'small' }, '예전에 GitHub로 가입했다면 ', loginLink('GitHub로 들어가기', 'link', '', '', '/api/login', '/mine'), '. 들어간 뒤 패스키를 더할 수 있습니다.')] : []),
  ]
}

let drawn = false
connect((state) => {
  const box = $('#login')
  if (state?.me) return box.replaceChildren(el('p', {}, `${state.me.login} 님으로 로그인했습니다.`), el('a', { className: 'button', href: back() }, '계속'))
  // 뒤늦게 다시 받아도 적던 닉네임은 지우지 않는다.
  if (drawn) return
  if (!state) return box.replaceChildren(el('p', {}, '지금은 로그인할 수 없습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  drawn = true
  box.replaceChildren(...(supported() ? form(state.login === 'github') : [el('p', {}, '이 브라우저는 패스키를 쓸 수 없습니다. Safari나 Chrome에서 열어 주세요.')]))
})

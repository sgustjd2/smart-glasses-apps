import { $, el, setParams } from './dom.ts'
import type { State } from './state.ts'

export type Answer = { ok: boolean; status: number; error?: string; field?: string; id?: string }

/** 바꾸는 요청을 보낸다. 받는 링크는 화면을 떠나므로 keepalive로 끝까지 보낸다. 큰 내용은 keepalive로 보낼 수 없다. */
export async function send(method: string, path: string, body?: unknown): Promise<Answer> {
  try {
    const response = await fetch(`/api/${path}`, { method, ...(body === undefined ? { keepalive: true } : { body: JSON.stringify(body) }) })
    const answer = response.status === 204 ? {} : await response.json().catch(() => ({}))
    return { ...answer, ok: response.ok, status: response.status }
  } catch {
    return { ok: false, status: 0 }
  }
}

/** 서버에서 읽는다. 읽지 못하면 null */
export const read = <T>(path: string) =>
  fetch(`/api/${path}`)
    .then((response) => (response.ok ? (response.json() as Promise<T>) : null))
    .catch(() => null)

const loginUrl = (page: string, back: string) => `${page}?back=${encodeURIComponent(back)}`

/** 보던 화면으로 돌아오는 로그인 링크 */
export function loginLink(label: string, className: string, extra = '', hash = '', page = 'login', back = '') {
  const href = () => loginUrl(page, back || location.pathname + location.search + hash) + extra
  const link = el('a', { className, href: href() }, label)
  // 검색이나 설치 방법을 바꾼 뒤에도 보던 그대로 돌아온다.
  link.onclick = () => void (link.href = href())
  return link
}

const FAILURES: Record<string, string> = {
  failed: '로그인하지 못했습니다. 다시 해 주세요.',
  unknown: '그 GitHub로 가입한 계정이 없습니다. 닉네임과 비밀번호로 새로 만들어 주세요.',
  taken: '다른 계정에 연결된 GitHub입니다. 로그아웃하고 GitHub로 들어가 주세요.',
  banned: '이용이 정지된 GitHub 계정은 연결할 수 없습니다.',
}
const failure = new URLSearchParams(location.search).get('login')
if (failure !== null) setParams({ login: '' })

const MENU: [string, string][] = [['./', '앱'], ['ranking', '순위'], ['guide', '설치 안내'], ['make', '만들기'], ['feedback', '의견'], ['submit', '앱 올리기']]

/** 상단 메뉴와 아래 링크. 화면마다 같다. */
function drawMenu() {
  const here = location.pathname.replace(/^\/|(index)?(\.html)?$/g, '')
  // 앱 상세에서는 '앱'이 속한 곳이라고만 알린다. 좁은 화면의 아래 탭만 이것도 고른 모양으로 그린다.
  const current = (path: string) => (path === here ? 'page' : path === '' && here === 'app' ? 'true' : null)
  const links = () => MENU.map(([href, label]) => el('a', { href, ariaCurrent: current(href === './' ? '' : href) }, label))
  // 넓은 화면은 메뉴, 이름, 계정 순서다. 올리기는 오른쪽 끝의 단추로 둔다.
  $('.brand').before(el('nav', { className: 'menu', ariaLabel: '메뉴' }, ...links().slice(0, -1)))
  // 돋보기(첫 화면), 계정, 올리기 단추는 오른쪽 한 묶음이다.
  const cta = el('a', { className: 'button second cta', href: 'submit', ariaCurrent: current('submit') }, '앱 올리기')
  const find = document.querySelector('.bar > .find')
  $('.bar').append(el('div', { className: 'bar-end' }, ...(find ? [find] : []), $('#account'), cta))
  document.querySelector('footer')?.prepend(el('nav', { className: 'menu', ariaLabel: '아래 메뉴' }, ...links()))
}

/** 서버 상태를 받아 그린다. 서버가 답하지 않으면 로그인과 순위 없이 앱 설명만 보인다. */
export function connect(draw: (state: State | null) => void) {
  drawMenu()
  let last: State | null = null
  const show = (state: State | null, message = '') => {
    last = state
    drawAccount(state, logout, message)
    draw(state)
  }
  const load = async () => {
    const state = await read<State>('state')
    // 이미 그린 뒤에 잠깐 끊긴 것이면 그대로 둔다.
    if (state || !last) show(state)
  }
  const logout = async () => {
    if (!(await send('POST', 'logout')).ok) return drawAccount(last, logout, '로그아웃하지 못했습니다. 다시 눌러 주세요.')
    show({ ...last!, me: null, favorites: [], invites: {}, invited: 0, pending: 0, reports: 0, feedback: 0 })
  }
  // 뒤로 와서 예전 화면이 그대로 나오면 다시 받는다.
  addEventListener('pageshow', (event) => event.persisted && load())
  // 로그인한 사람의 실패는 GitHub 연결에 실패한 것이다.
  read<State>('state').then((state) =>
    show(state, failure === null ? '' : state?.me && failure === 'failed' ? 'GitHub를 연결하지 못했습니다. 다시 해 주세요.' : (FAILURES[failure] ?? FAILURES.failed)))
  return load
}

function drawAccount(state: State | null, logout: () => void, message: string) {
  const nodes: (Node | false)[] = [message !== '' && el('span', { role: 'alert' }, message),]
  if (state?.me) {
    const todo = state.pending + state.reports + state.feedback + state.invited
    const out = el('button', { type: 'button', className: 'plain' }, '로그아웃')
    out.onclick = logout
    const manage = state.me.admin && el('a', { className: 'link', href: 'manage' }, todo ? `사이트 관리 (할 일 ${todo})` : '사이트 관리')
    const mine = el('a', { className: 'link', href: 'mine' }, '내 활동')
    const name = state.me.admin && todo ? `${state.me.login} (${todo})` : state.me.login
    nodes.push(el('details', { className: 'me' }, el('summary', {}, name), el('div', {}, ...[manage, mine, out].filter((node) => node !== false))))
  } else if (state && !/^\/login(\.html)?$/.test(location.pathname)) {
    nodes.push(loginLink('로그인', 'link'))
    if (state.login === 'test') nodes.push(loginLink('시험 계정으로 로그인', 'link', '', '', '/api/login'), loginLink('시험 관리자로 로그인', 'link', '&as=admin', '', '/api/login'))
  }
  $('#account').replaceChildren(...nodes.filter((node) => node !== false))
}

/** 한 번 더 눌러야 실행되는 단추. 더블클릭으로는 실행되지 않고, 다른 곳을 누르거나 5초가 지나면 처음으로 돌아간다. */
export function twice(label: string, again: string, action: () => Promise<Answer>, done: () => void) {
  const button = el('button', { type: 'button', className: 'button second' }, label)
  let armed = false
  let timer: ReturnType<typeof setTimeout>
  const outside = (event: Event) => event.target !== button && reset()
  const reset = () => {
    clearTimeout(timer)
    removeEventListener('pointerdown', outside)
    armed = false
    button.textContent = label
  }
  button.onblur = reset
  button.onclick = async (event) => {
    if (event.detail > 1) return
    if (!armed) {
      armed = true
      timer = setTimeout(reset, 5000)
      addEventListener('pointerdown', outside)
      button.textContent = again
      return
    }
    reset()
    button.disabled = true
    const { ok, error } = await action()
    button.disabled = false
    if (ok) return done()
    button.after(el('span', { role: 'alert', className: 'small' }, error ?? '하지 못했습니다. 잠시 뒤에 다시 해 주세요.'))
  }
  return button
}

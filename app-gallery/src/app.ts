import { connect, loginLink, send } from './account.ts'
import { BUILT_IN, loadShared, type Entry } from './catalog.ts'
import { detail } from './detail.ts'
import { $, el } from './dom.ts'
import type { State } from './state.ts'

let state: State | null = null
let app: Entry | undefined

function drawFavorite(app: Entry, state: State | null) {
  const box = $('#favorite')
  const { downloads = 0, favorites = 0 } = state?.counts[app.id] ?? {}
  $('#saved').textContent = [downloads && `받기 누른 수 ${downloads}`, favorites && `즐겨찾기 ${favorites}`].filter(Boolean).join(' · ')
  if (!state?.me) {
    box.replaceChildren(...(state?.login ? [loginLink('로그인하고 즐겨찾기', 'button second')] : []))
    return
  }
  const saved = state.favorites.includes(app.id)
  // 누른 단추를 그대로 두어 초점이 사라지지 않게 한다.
  const button = box.querySelector('button') ?? el('button', { type: 'button', className: 'button second' })
  button.textContent = saved ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'
  button.onclick = async () => {
    button.disabled = true
    const { ok, status } = await send(saved ? 'DELETE' : 'PUT', `favorites/${app.id}`)
    // 로그인이 풀렸으면 로그인 단추로 바뀐다.
    if (ok || status === 401) await reload()
    button.disabled = false
    button.focus()
    if (!ok && status !== 401) $('#saved').textContent = '저장하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'
  }
  box.replaceChildren(button)
}

const reload = connect((next) => {
  state = next
  if (app) drawFavorite(app, state)
})

function show(entry: Entry) {
  app = entry
  document.title = `${entry.name} · 글래스 스토어`
  $('#app').replaceChildren(detail(entry))
  drawFavorite(entry, state)
  // 다른 사람이 올린 앱은 늦게 그려져서 브라우저가 #install로 가지 못한다.
  if (location.hash === '#install') $('#install').scrollIntoView()
}

function missing(title: string, again: boolean) {
  document.title = `${title} · 글래스 스토어`
  const button = el('button', { type: 'button', className: 'button' }, '다시 불러오기')
  button.onclick = open
  $('#app').replaceChildren(el('h1', {}, title), ...(again ? [el('p', {}, button)] : []))
}

async function open() {
  const id = new URLSearchParams(location.search).get('id')
  const own = BUILT_IN.find((item) => item.id === id)
  if (own) return show(own)
  $('#app').replaceChildren(el('p', { role: 'status' }, '불러오는 중입니다.'))
  const shared = await loadShared()
  const found = shared?.find((item) => item.id === id)
  if (found) show(found)
  else if (shared) missing('이 앱을 찾을 수 없습니다', false)
  else missing('지금은 앱을 불러오지 못했습니다', true)
}

// 목록에서 쓰던 검색과 분류로 돌아간다.
$<HTMLAnchorElement>('nav a').href = `./${sessionStorage.getItem('list') ?? ''}`
open()

import { connect, loginLink, send } from './account.ts'
import { appCard } from './card.ts'
import { BUILT_IN, loadShared, type Entry } from './catalog.ts'
import { detail, section } from './detail.ts'
import { $, el } from './dom.ts'
import { drawInvite } from './invite.ts'
import { drawRatings } from './ratings.ts'
import { REPORT_REASONS, type State } from './state.ts'

let state: State | null = null
let app: Entry | undefined
/** 설치 방법을 바꿔도 적던 이메일이 남도록 한 번만 만든다. */
const invite = el('div', { id: 'invite' })
let asker: string | undefined

/** 보는 사람이나 요청 상태가 바뀔 때만 다시 그린다. */
function drawAsk(app: Entry, state: State | null) {
  if (app.maker !== undefined || !app.installs.some((install) => install.kind === 'beta')) return
  const now = `${app.id} ${state?.me?.login} ${state?.me?.banned} ${state?.login} ${state?.invites[app.id]}`
  if (now === asker) return
  asker = now
  drawInvite(invite, app.id, state, reload)
}

/** 주소가 #ratings면 리뷰를 그린 뒤 한 번만 간다. */
let jump = location.hash === '#ratings'
/** 누가 보는지 바뀔 때만 리뷰를 다시 그린다. 적는 중인 글이 지워지지 않는다. */
let reviewer: string | undefined

function drawReviews(app: Entry, state: State | null) {
  const now = `${app.id} ${state?.me?.login} ${state?.me?.banned} ${state?.login}`
  if (now === reviewer) return
  reviewer = now
  drawRatings($('#ratings'), app.id, state).then(() => {
    if (jump) $('#ratings').scrollIntoView()
    jump = false
  })
}

function drawFavorite(app: Entry, state: State | null) {
  const box = $('#favorite')
  const { downloads = 0, favorites = 0 } = state?.counts[app.id] ?? {}
  clearTimeout(telling)
  counted = () => {
    $('#saved').classList.remove('told')
    $('#saved').textContent = [downloads && `받기 누른 수 ${downloads}`, favorites && `즐겨찾기 ${favorites}`].filter(Boolean).join(' · ')
  }
  counted()
  if (!state?.me) {
    box.replaceChildren(...(state ? [loginLink('로그인하고 즐겨찾기', 'button second')] : []))
    return
  }
  const saved = state.favorites.includes(app.id)
  // 좁은 화면의 하트 모양이 따른다.
  box.dataset.saved = saved ? '1' : ''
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
    if (!ok && status !== 401) tell('저장하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
  }
  box.replaceChildren(button)
}

/** 알림을 거두고 받기와 즐겨찾기 수를 다시 적는다. */
let counted = () => {}

/** 누른 결과를 알린다. 좁은 화면에서는 아래 막대 위에 뜬다. */
let telling: ReturnType<typeof setTimeout>
function tell(message: string, back?: () => void) {
  clearTimeout(telling)
  $('#saved').textContent = message
  $('#saved').classList.add('told')
  if (back) telling = setTimeout(back, 3000)
}

/** 폰의 공유 창을 연다. 없으면 주소를 복사한다. */
function shareButton(app: Entry) {
  const url = `${location.origin}/app?id=${encodeURIComponent(app.id)}`
  const button = el('button', { type: 'button', className: 'button second' }, '링크 공유')
  button.onclick = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: app.name, url })
    } catch (error) {
      // 공유 창을 그냥 닫았다.
      if ((error as Error).name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(url)
      tell('주소를 복사했습니다.', counted)
    } catch {
      tell(`복사하지 못했습니다. 이 주소를 직접 복사해 주세요: ${url}`)
    }
  }
  return button
}

const TABS = [['usage', '쓰는 법'], ['install', '설치'], ['ratings', '리뷰']] as const
let tab = 'usage'

/** 고른 탭의 구역만 보인다. */
function showTab(name: string) {
  tab = name
  for (const part of document.querySelectorAll<HTMLElement>('#app [data-tab]')) part.hidden = part.dataset.tab !== name
  for (const button of document.querySelectorAll<HTMLButtonElement>('.tabbar button')) button.ariaPressed = String(button.value === name)
}

function tabbar() {
  const buttons = TABS.map(([value, label]) => {
    const button = el('button', { type: 'button', value }, label)
    button.onclick = () => showTab(value)
    return button
  })
  return el('div', { className: 'tabbar', role: 'group', ariaLabel: '볼 내용' }, ...buttons)
}

/** #install처럼 접힌 탭 안을 가리키면 그 탭을 먼저 연다. */
function reveal(hash: string) {
  const target = hash && document.getElementById(hash.slice(1))
  const part = target && target.closest<HTMLElement>('[data-tab]')
  if (!part) return
  showTab(part.dataset.tab!)
  target.scrollIntoView()
}
addEventListener('hashchange', () => reveal(location.hash))
// 주소가 이미 그 #이면 hashchange가 없어, 누를 때도 연다.
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')
  if (link) reveal(link.hash)
})

const wide = matchMedia('(min-width: 1024px)')
/** 확인 상태와 앱 정보는 넓은 화면에서 오른쪽 칸에, 좁은 화면에서는 탭 내용 뒤에 둔다. 좁은 화면에서 위에 두면 탭이 한참 아래로 밀린다. */
function placeSide() {
  const detail = document.querySelector<HTMLElement>('#app > .detail')
  if (!detail) return
  const side = detail.querySelector(':scope > .side')
  const [checks, info, privacy] = ['.checks', '.info', '.privacy'].map((name) => detail.querySelector<HTMLElement>(name)!)
  if (!wide.matches) {
    detail.append(checks, privacy, info)
    side?.remove()
  } else if (!side) detail.append(el('aside', { className: 'side' }, checks, info, privacy))
}
wide.addEventListener('change', placeSide)

/** 로그인한 사람에게 보이는 신고 칸 */
function reportBox(app: Entry) {
  const reason = el('select', { id: 'report-reason' }, ...REPORT_REASONS.map((item) => el('option', { value: item }, item)))
  const text = el('textarea', { id: 'report-detail', rows: 3, maxLength: 300 })
  const submit = el('button', { type: 'button', className: 'button second' }, '신고 보내기')
  const message = el('p', { role: 'status', className: 'small' })
  submit.onclick = async () => {
    submit.disabled = true
    const { ok, error } = await send('POST', `reports/${app.id}`, { reason: reason.value, detail: text.value })
    submit.disabled = ok
    message.textContent = ok ? '신고를 보냈습니다. 관리자가 확인합니다.' : (error ?? '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.')
  }
  const box = el(
    'details',
    { id: 'report' },
    el('summary', {}, '이 앱에 문제가 있나요?'),
    el('div', { className: 'field' }, el('label', { htmlFor: reason.id }, '신고 이유'), reason),
    el('div', { className: 'field' }, el('label', { htmlFor: text.id }, '자세한 내용', el('span', { className: 'small' }, ' (선택)')), text),
    el('div', { className: 'actions' }, submit),
    message,
  )
  box.setAttribute('data-tab', 'ratings')
  return box
}

function drawReport(app: Entry, state: State | null) {
  const open = document.querySelector('#report')
  // 적는 중인 칸은 다시 그리지 않는다.
  if (!state?.me || state.me.banned) open?.remove()
  else if (!open) {
    $('#ratings').after(reportBox(app))
    showTab(tab)
  }
}

const reload = connect((next) => {
  state = next
  if (!app) return
  drawFavorite(app, state)
  drawAsk(app, state)
  drawReviews(app, state)
  drawReport(app, state)
})

function show(entry: Entry, others: Entry[] = []) {
  app = entry
  document.title = `${entry.name} · Even 앱 모음`
  $('#app').replaceChildren(detail(entry, false, invite))
  if (others.length) $('#app').append(section('만든 사람의 다른 앱', el('ul', {}, ...others.map((item) => el('li', {}, el('a', { href: `app?id=${item.id}` }, item.name))))))
  similar(entry)
  const ratings = el('section', { id: 'ratings' })
  ratings.setAttribute('data-tab', 'ratings')
  // 리뷰는 설치 구역 바로 뒤, 첫 묶음 안에 둔다.
  ;($('#app').querySelector('#troubles') ?? $('#app').querySelector('#install')!).after(ratings)
  $('#share').replaceChildren(shareButton(entry))
  $('#app .about [data-tab]').before(tabbar())
  placeSide()
  reviewer = undefined
  drawFavorite(entry, state)
  asker = undefined
  if (state) drawAsk(entry, state)
  // 상태를 받기 전이면 받은 뒤에 그린다.
  if (state) drawReviews(entry, state)
  drawReport(entry, state)
  showTab(new URLSearchParams(location.search).has('install') ? 'install' : 'usage')
  reveal(location.hash)
  // 다른 사람이 올린 앱은 늦게 그려져서 브라우저가 #install로 가지 못한다.
  if (['#install', '#usage', '#troubles'].includes(location.hash)) document.querySelector(location.hash)?.scrollIntoView()
}

/** 같은 분류의 앱 넷까지 */
function similar(entry: Entry) {
  const alike = [...BUILT_IN, ...shared].filter((item) => item.category === entry.category && item.id !== entry.id && !(entry.maker !== undefined && item.maker === entry.maker))
  if (!alike.length) return
  const box = section('비슷한 앱', el('ul', { className: 'cards' }, ...alike.slice(0, 4).map((item) => el('li', {}, appCard(item)))))
  box.className = 'similar'
  $('#app').append(box)
}

/** 다른 사람이 올린 앱. 올라온 앱을 볼 때만 받는다. */
let shared: Entry[] = []

function missing(title: string, again: boolean) {
  document.title = `${title} · Even 앱 모음`
  const button = el('button', { type: 'button', className: 'button' }, '다시 불러오기')
  button.onclick = open
  $('#app').replaceChildren(el('h1', {}, title), ...(again ? [el('p', {}, button)] : []))
}

async function open() {
  const id = new URLSearchParams(location.search).get('id')
  const own = BUILT_IN.find((item) => item.id === id)
  if (own) return show(own)
  $('#app').replaceChildren(el('p', { role: 'status' }, '불러오는 중입니다.'))
  const loaded = await loadShared()
  shared = loaded ?? []
  const found = loaded?.find((item) => item.id === id)
  if (found) show(found, shared.filter((item) => item.maker === found.maker && item.id !== found.id))
  else if (loaded) missing('이 앱을 찾을 수 없습니다', false)
  else missing('지금은 앱을 불러오지 못했습니다', true)
}

// 목록에서 쓰던 검색과 분류, 보던 자리로 돌아간다.
for (const link of document.querySelectorAll<HTMLAnchorElement>('a.back')) {
  link.href = `./${sessionStorage.getItem('list') ?? ''}`
  link.onclick = () => sessionStorage.setItem('return', '1')
}
open()

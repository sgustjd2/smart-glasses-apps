import { connect, loginLink, send } from './account.ts'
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

/** 긴 화면에서 구역으로 바로 간다. */
function jumps() {
  const parts: [string, string][] = [['usage', '쓰는 방법'], ['install', '설치'], ['troubles', '막힐 때'], ['ratings', '리뷰']]
  return el('nav', { className: 'jumps menu', ariaLabel: '이 화면 안에서 이동' }, ...parts.filter(([id]) => document.getElementById(id)).map(([id, label]) => el('a', { href: `#${id}` }, label)))
}

const narrow = matchMedia('(max-width: 767px)')
/** 좁은 화면에서는 미리 보기 아래에 두어야 화면에 붙어 따라온다. */
function placeJumps(nav = document.querySelector('.jumps')) {
  if (!nav) return
  if (narrow.matches) $('#app .about').before(nav)
  else $('#app header').append(nav)
}
narrow.addEventListener('change', () => placeJumps())

const wide = matchMedia('(min-width: 1024px)')
/** 넓은 화면에서는 확인 상태와 앱 정보를 오른쪽 칸에 모은다. */
function placeSide() {
  const detail = document.querySelector<HTMLElement>('#app > .detail')
  if (!detail) return
  const side = detail.querySelector(':scope > .side')
  if (wide.matches && !side) detail.append(el('aside', { className: 'side' }, ...['.checks', '.info', '.privacy'].map((name) => detail.querySelector<HTMLElement>(name)!)))
  if (!wide.matches && side) {
    detail.querySelector('.about > div')!.prepend(side.querySelector('.checks')!)
    detail.append(side.querySelector('.privacy')!, side.querySelector('.info')!)
    side.remove()
  }
}
wide.addEventListener('change', placeSide)

/** 지금 읽는 구역의 탭을 표시한다. */
function mark() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.jumps a')]
  const passed = links.filter((link) => document.querySelector(link.hash)!.getBoundingClientRect().top < 75)
  const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
  const now = end && passed.length ? links.at(-1) : passed.at(-1)
  for (const link of links) {
    if (link === now) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
}
addEventListener('scroll', mark, { passive: true })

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
  return el(
    'details',
    { id: 'report' },
    el('summary', {}, '이 앱에 문제가 있나요?'),
    el('div', { className: 'field' }, el('label', { htmlFor: reason.id }, '신고 이유'), reason),
    el('div', { className: 'field' }, el('label', { htmlFor: text.id }, '자세한 내용', el('span', { className: 'small' }, ' (선택)')), text),
    el('div', { className: 'actions' }, submit),
    message,
  )
}

function drawReport(app: Entry, state: State | null) {
  const open = document.querySelector('#report')
  // 적는 중인 칸은 다시 그리지 않는다.
  if (!state?.me || state.me.banned) open?.remove()
  else if (!open) $('#app').append(reportBox(app))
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
  document.title = `${entry.name} · 글래스 스토어`
  $('#app').replaceChildren(detail(entry, false, invite))
  if (others.length) $('#app').append(section('만든 사람의 다른 앱', el('ul', {}, ...others.map((item) => el('li', {}, el('a', { href: `app?id=${item.id}` }, item.name))))))
  $('#app').append(el('div', { className: 'detail' }, el('section', { id: 'ratings' })))
  $('#share').replaceChildren(shareButton(entry))
  placeJumps(jumps())
  placeSide()
  reviewer = undefined
  drawFavorite(entry, state)
  asker = undefined
  if (state) drawAsk(entry, state)
  // 상태를 받기 전이면 받은 뒤에 그린다.
  if (state) drawReviews(entry, state)
  drawReport(entry, state)
  // 다른 사람이 올린 앱은 늦게 그려져서 브라우저가 #install로 가지 못한다.
  if (['#install', '#usage', '#troubles'].includes(location.hash)) document.querySelector(location.hash)?.scrollIntoView()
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
  if (found) show(found, shared!.filter((item) => item.maker === found.maker && item.id !== found.id))
  else if (shared) missing('이 앱을 찾을 수 없습니다', false)
  else missing('지금은 앱을 불러오지 못했습니다', true)
}

// 목록에서 쓰던 검색과 분류, 보던 자리로 돌아간다.
for (const link of document.querySelectorAll<HTMLAnchorElement>('a.back')) {
  link.href = `./${sessionStorage.getItem('list') ?? ''}`
  link.onclick = () => sessionStorage.setItem('return', '1')
}
open()

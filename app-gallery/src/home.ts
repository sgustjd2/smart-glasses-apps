import { connect } from './account.ts'
import { BUILT_IN, loadShared, type Entry } from './catalog.ts'
import { $, el, peek, setParams } from './dom.ts'
import { defaultInstall, INSTALLS } from './installs.ts'
import { rank, scores, search, sortApps, type Sort } from './search.ts'
import { day, rated, type State } from './state.ts'
import { CATEGORIES } from './types.ts'

const input = $<HTMLInputElement>('#q')
const mine = $<HTMLInputElement>('#mine')

const SORTS: [Sort, string][] = [['', '기본 순'], ['updated', '최근 업데이트 순'], ['downloads', '받기 누른 순'], ['favorites', '즐겨찾기 순'], ['rating', '평점 순']]
const categories = ['', ...CATEGORIES]
const params = new URLSearchParams(location.search)
let category = categories.find((name) => name === params.get('category')) ?? ''
let sort = SORTS.find(([value]) => value === params.get('sort'))?.[0] ?? ''
let state: State | null = null
let apps = BUILT_IN
input.value = params.get('q') ?? ''
mine.checked = params.has('mine')

/** 라디오 한 묶음을 만들고, 첫 번째를 고르는 함수를 돌려준다. */
function choices(box: string, name: string, options: [string, string, number?][], chosen: string, pick: (value: string) => void) {
  const pill = el('span', { className: 'pill', ariaHidden: 'true' })
  const segment = el('div', { className: 'segment' }, pill)
  $(box).append(segment)
  // 고른 칸의 자리를 잰다. 줄이 감기거나 글꼴이 바뀌거나 숨김이 풀리면 다시 잰다.
  const place = () => {
    const label = segment.querySelector<HTMLElement>('label:has(:checked)')
    // 숨겨져 있으면 잴 수 없다. 다시 보일 때는 미끄러지지 않고 바로 놓는다.
    if (!label?.offsetWidth) return void pill.classList.remove('ready')
    // 옆으로 미는 줄에서는 고른 칸이 보이는 자리로 옮긴다. 화면은 움직이지 않는다.
    const hidden = label.offsetLeft < segment.scrollLeft || label.offsetLeft + label.offsetWidth > segment.scrollLeft + segment.clientWidth
    if (hidden) segment.scrollLeft = label.offsetLeft - parseFloat(getComputedStyle(segment).paddingLeft)
    pill.style.width = `${label.offsetWidth}px`
    pill.style.height = `${label.offsetHeight}px`
    pill.style.transform = `translate(${label.offsetLeft}px, ${label.offsetTop}px)`
    requestAnimationFrame(() => pill.classList.add('ready'))
  }
  new ResizeObserver(place).observe(segment)
  segment.addEventListener('change', place)
  const radios = options.map(([value, label, count]) => {
    const radio = el('input', { type: 'radio', name, value, checked: value === chosen, autocomplete: 'off' })
    radio.onchange = () => {
      pick(value)
      update()
    }
    // 좁은 화면에서는 가운뎃점 뒤를 눈에서만 감춰 다섯 칸에 다 넣는다.
    const [short, ...rest] = label.split('·')
    segment.append(el('label', {}, radio, el('span', {}, short, rest.length > 0 && el('span', { className: 'rest' }, `·${rest.join('·')}`)), count !== undefined && el('span', { className: 'many' }, String(count))))
    return radio
  })
  const counted = (numbers: number[]) => segment.querySelectorAll('.many').forEach((node, i) => (node.textContent = String(numbers[i])))
  const reset = () => {
    radios[0].checked = true
    place()
    pick('')
  }
  return { reset, counted }
}
const filter = choices('#filters', 'category', categories.map((name) => [name, name || '전체', BUILT_IN.filter((app) => !name || app.category === name).length]), category, (value) => (category = value))
const order = $<HTMLSelectElement>('#sort')
order.append(...SORTS.map(([value, label]) => el('option', { value }, label)))
order.value = sort
const narrow = matchMedia('(max-width: 767px)')
// 검색칸이 화면 밖으로 나가면 상단 막대의 돋보기로 돌아간다.
const find = el('button', { type: 'button', className: 'plain find', ariaLabel: '앱 찾기', hidden: true })
find.onclick = () => {
  // 아이폰은 누른 자리에서 바로 초점을 줘야 자판이 뜬다.
  input.focus({ preventScroll: true })
  scrollTo(0, 0)
}
$('#account').before(find)
addEventListener('scroll', () => (find.hidden = input.getBoundingClientRect().bottom > $('.bar').offsetHeight), { passive: true })
// 고정된 분류 줄이 붙을 자리
new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${$('.bar').offsetHeight}px`)).observe($('.bar'))
// 목록 중간에서 분류를 바꾸면 목록의 처음으로 간다.
$('#filters').addEventListener('change', () => {
  const top = $('.store').getBoundingClientRect().top + scrollY - $('.bar').offsetHeight
  if (narrow.matches && scrollY > top) scrollTo(0, top)
})
order.onchange = () => {
  sort = order.value as Sort
  update()
}

const rows = new Map(BUILT_IN.map(row))

// 첫 화면 둘레에 흩어 놓는 안경 화면. 꾸밈이라 읽어 주지 않는다.
// 작은 조각에서도 읽히게 글자 자리가 좁고 낮은(크게 보이는) 화면 여섯 개만 고른다.
$('#tiles').append(...BUILT_IN.filter((app) => app.screen.crop.w <= 260 && app.screen.crop.h <= 190).slice(0, 6).map((app) => el('div', { className: 'tile' }, peek(app))))
// 검색은 화면 위에 있고 목록은 아래에 있어, Enter를 누르면 목록으로 간다.
input.onkeydown = (event) => {
  if (event.key === 'Enter' && !event.isComposing) $('#store').scrollIntoView()
}

/** 진열대의 앱 하나 */
function row(app: Entry) {
  const counts = el('p', { className: 'small', hidden: true })
  const link = el(
    'a',
    { href: `app?id=${encodeURIComponent(app.id)}` },
    peek(app),
    el('h2', {}, app.name),
    el('p', {}, app.summary),
    el('p', { className: 'small' }, `${INSTALLS[defaultInstall(app).kind].short} · ${app.status}`),
    app.maker !== undefined && el('p', { className: 'small' }, `만든 사람 ${app.maker}`),
    counts,
  )
  return [app, { row: el('li', {}, link), counts }] as const
}

function countText(app: Entry) {
  const own = state?.counts[app.id]
  const place = rank(apps, scores(state), sort, app)
  return [sort === 'updated' && app.updated && `업데이트 ${day(app.updated)}`, rated(state?.stars[app.id]), place && `${place}위`, own?.downloads && `받기 누른 수 ${own.downloads}`, own?.favorites && `즐겨찾기 ${own.favorites}`].filter(Boolean).join(' · ')
}

function update() {
  $('#notice').hidden = !apps.every((app) => app.unchecked.includes('실제 안경'))
  const counts = scores(state)
  filter.counted(categories.map((name) => apps.filter((app) => !name || app.category === name).length))
  const onlyMine = Boolean(state?.me) && mine.checked
  const sorted = sortApps(apps, counts, sort)
  const found = search(sorted, input.value, category).filter((app) => !onlyMine || state!.favorites.includes(app.id))
  for (const [app, { row, counts }] of rows) {
    row.hidden = !found.includes(app)
    counts.textContent = countText(app)
    counts.hidden = !counts.textContent
  }
  // 순서가 그대로면 옮기지 않는다. 옮기면 초점과 스크롤이 흔들린다.
  const items = sorted.map((app) => rows.get(app)!.row)
  if (items.some((row, i) => $('#list').children[i] !== row)) $('#list').replaceChildren(...items)

  $('#rank-note').textContent =
    sort && sort !== 'updated' && !sorted.some((app) => counts[app.id]?.[sort as 'downloads'])
      ? '아직 순위가 없습니다.'
      : sort === 'downloads'
        ? '설치한 수가 아니라, 앱 페이지에서 받는 링크를 누른 사람의 수입니다. 받는 파일이 없는 앱은 순위가 없습니다.'
        : ''
  $('#rank-note').hidden = !state || !$('#rank-note').textContent
  $('#count').textContent = `앱 ${found.length}개`
  $('#found').hidden = !input.value.trim()
  $('#found').textContent = found.length ? `앱 ${found.length}개를 찾았습니다. Enter를 누르면 목록으로 갑니다.` : '맞는 앱이 없습니다.'
  $('#empty').hidden = found.length > 0
  const words = input.value.trim()
  const place = [onlyMine && '즐겨찾기', category].filter(Boolean).join(', ')
  $('#empty-text').textContent = words
    ? `${place && `${place}에는 `}‘${words}’에 맞는 앱이 없습니다.${place ? '' : ' 다른 말로 찾거나 전체 앱을 보세요.'}`
    : onlyMine && !state!.favorites.length
      ? '아직 즐겨찾기한 앱이 없습니다. 앱 페이지에서 넣을 수 있습니다.'
      : `${place}에 맞는 앱이 없습니다.`
  $('#reset').textContent = words && place ? '모든 앱에서 찾기' : '전체 앱 보기'
  setParams({ q: words, category, sort, mine: mine.checked ? '1' : '' })
  sessionStorage.setItem('list', location.search)
}

input.oninput = mine.onchange = update
$('#reset').onclick = () => {
  if (!category && !(state?.me && mine.checked)) input.value = ''
  mine.checked = false
  filter.reset()
  update()
  input.focus({ preventScroll: true })
}
// 앱에서 "앱 목록"으로 돌아오면 보던 자리로 간다. 상태와 올라온 앱을 받아 자리가 정해진 뒤에 옮긴다.
let returnTo = sessionStorage.getItem('return') ? Number(sessionStorage.getItem('listY')) : 0
sessionStorage.removeItem('return')
let waiting = 2
// 검색이나 분류가 담긴 주소로 들어오면 목록을 먼저 보여 준다.
const toList = !returnTo && ['q', 'category', 'sort', 'mine'].some((key) => params.has(key))
function settled() {
  if (--waiting) return
  if (returnTo) scrollTo(0, returnTo)
  else if (toList) $('#store').scrollIntoView()
}
$('#list').addEventListener('click', () => sessionStorage.setItem('listY', String(scrollY)))

update()
let first = true
connect((next) => {
  state = next
  $('#sorts').hidden = !state
  $('#mine-label').hidden = !state?.me
  update()
  if (first) settled()
  first = false
})

loadShared().then((shared) => {
  $('#shared-failed').hidden = shared !== null
  if (shared?.length) {
    apps = [...BUILT_IN, ...shared]
    for (const app of shared) rows.set(...row(app))
    update()
  }
  settled()
})

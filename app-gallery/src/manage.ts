import { connect, read, send, twice } from './account.ts'
import { imageUrl, loadShared, toEntry, type Entry } from './catalog.ts'
import { detail } from './detail.ts'
import { $, el } from './dom.ts'
import { allUrls, type Draft } from './draft.ts'
import type { Review, State } from './state.ts'

const NAMES: Record<keyof Draft, string> = {
  name: '이름', summary: '한 줄 소개', category: '분류', version: '버전', source: '소스 주소', screen: '안경 화면의 글과 자리', real: '실제 안경에서 확인', checked: '확인한 것',
  unchecked: '아직 확인하지 않은 것', caution: '주의', controls: '안경 조작', usage: '쓰는 방법', installs: '설치 방법', troubles: '막힐 때', privacy: '개인정보',
}

const lines = (value: unknown): string => {
  if (typeof value === 'boolean') return value ? '예' : '아니요'
  return typeof value === 'object' && value ? Object.values(value).map(lines).join('\n') : String(value)
}
const plain = (value: unknown) => lines(value) || '(없음)'

function changes({ before, data, images }: Review) {
  if (!before) return el('p', {}, '처음 올린 앱입니다.')
  const keys = (Object.keys(NAMES) as (keyof Draft)[]).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(data[key]))
  const pictures = [images.glasses && '안경 화면 그림이 바뀌었습니다.', images.phone && '폰 화면 그림이 바뀌었습니다.'].filter((text) => text !== false)
  if (!keys.length && !pictures.length) return el('p', {}, '공개된 내용과 같습니다.')
  return el(
    'div',
    {},
    ...pictures.map((text) => el('p', {}, text)),
    ...keys.map((key) => el('div', { className: 'change' }, el('h3', {}, NAMES[key]), el('div', {}, el('b', {}, '공개된 내용'), el('p', {}, plain(before[key]))), el('div', {}, el('b', {}, '바꿀 내용'), el('p', {}, plain(data[key]))))),
  )
}

function show(item: Review) {
  const reason = el('textarea', { rows: 3, id: 'reason', maxLength: 500 })
  const approve = el('button', { type: 'button', className: 'button' }, '승인하고 공개하기')
  const reject = el('button', { type: 'button', className: 'button second' }, '이유를 보내고 돌려보내기')
  const message = el('p', { role: 'alert' })
  const decide = async (yes: boolean) => {
    if (!yes && !reason.value.trim()) {
      message.textContent = '돌려보내는 이유를 적어 주세요.'
      return reason.focus()
    }
    approve.disabled = reject.disabled = true
    // 지금 화면에 보이는 rev만 승인된다.
    const { ok, error } = await send('POST', `review/${item.id}`, { rev: item.rev, approve: yes, reason: reason.value })
    if (ok) return location.assign('manage')
    approve.disabled = reject.disabled = false
    message.textContent = error ?? '처리하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'
  }
  approve.onclick = () => decide(true)
  reject.onclick = () => decide(false)
  $('#manage').replaceChildren(
    el('p', {}, el('a', { className: 'link', href: 'manage' }, '기다리는 앱 목록')),
    el('h2', {}, '바뀐 곳'),
    changes(item),
    el('h2', {}, '들어 있는 주소'),
    el('ul', { className: 'urls' }, ...allUrls(item.data).map((url) => el('li', {}, url))),
    el('h2', {}, '공개될 화면'),
    el('p', {}, '안경 화면 그림 전체'),
    el('img', { className: 'whole', src: imageUrl(item, 'glasses', true), alt: item.data.screen.text }),
    detail(toEntry(item, true), true),
    el(
      'section',
      { className: 'decide' },
      el('h2', {}, '결정'),
      el('div', { className: 'field' }, el('label', { htmlFor: 'reason' }, '돌려보내는 이유'), el('p', { className: 'small' }, '올린 사람에게 그대로 보입니다.'), reason),
      el('div', { className: 'actions' }, approve, reject),
      message,
    ),
  )
}

/** 다른 사람이 올려 공개된 앱 하나 */
function sharedRow(app: Entry, { counts }: State) {
  const { downloads = 0, favorites = 0 } = counts[app.id] ?? {}
  return el(
    'li',
    {},
    el('h3', {}, el('a', { href: `app?id=${app.id}` }, app.name)),
    el('p', {}, `${app.maker} 님 · 버전 ${app.version} · 받기 누른 수 ${downloads} · 즐겨찾기 ${favorites}`),
    el('div', { className: 'actions' }, twice('앱 내리기', '한 번 더 누르면 앱과 기록을 지웁니다(되돌릴 수 없음)', () => send('DELETE', `apps/${app.id}`), reload)),
  )
}

async function load(state: State) {
  const id = new URLSearchParams(location.search).get('id')
  const [items, shared] = await Promise.all([read<Review[]>('review'), id ? [] : loadShared()])
  if (!items || !shared) return $('#manage').replaceChildren(el('p', { role: 'alert' }, '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  const item = items.find((one) => one.id === id)
  if (item) return show(item)
  const waiting = items.map((one) => el('li', {}, el('h3', {}, el('a', { href: `manage?id=${one.id}` }, one.data.name)), el('p', {}, `${one.login} 님 · ${one.before ? '고친 앱' : '새 앱'}`)))
  $('#manage').replaceChildren(
    ...(id ? [el('p', {}, '이미 처리했거나 취소된 신청입니다. ', el('a', { href: 'manage' }, '스토어 관리로 돌아가기'))] : []),
    el('h2', {}, '승인을 기다리는 앱'),
    waiting.length ? el('ul', { className: 'rows' }, ...waiting) : el('p', {}, '기다리는 앱이 없습니다.'),
    ...(id ? [] : [el('h2', {}, '다른 사람이 올린 앱'), shared.length ? el('ul', { className: 'rows' }, ...shared.map((app) => sharedRow(app, state))) : el('p', {}, '아직 없습니다.')]),
  )
}

let opened = false
const reload = connect((state) => {
  if (!state?.me?.admin) {
    const text = !state ? '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.' : state.me ? '관리자만 볼 수 있습니다.' : '관리자로 로그인해 주세요.'
    return $('#manage').replaceChildren(el('p', {}, text))
  }
  // 신청을 읽는 중에는 다시 그리지 않는다. 적던 이유가 지워진다.
  if (opened && location.search) return
  opened = true
  load(state)
})

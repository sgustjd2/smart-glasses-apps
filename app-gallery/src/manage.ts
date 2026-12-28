import { connect, read, send, twice, type Answer } from './account.ts'
import { imageUrl, loadShared, toEntry, type Entry } from './catalog.ts'
import { detail } from './detail.ts'
import { $, el } from './dom.ts'
import { allUrls, type Draft } from './draft.ts'
import { day, type Feedback, type InviteRequest, type LogEntry, type Members, type Member, type Report, type Review, type State } from './state.ts'

const NAMES: Record<keyof Draft, string> = {
  name: '이름', summary: '한 줄 소개', category: '분류', version: '버전', source: '소스 주소', screen: '안경 화면의 글과 자리', changes: '바뀐 점', real: '실제 안경에서 확인', checked: '확인한 것',
  unchecked: '아직 확인하지 않은 것', caution: '주의', controls: '안경 조작', usage: '쓰는 방법', installs: '설치 방법', troubles: '막힐 때', privacy: '개인정보',
}

const lines = (value: unknown): string => {
  if (typeof value === 'boolean') return value ? '예' : '아니요'
  return typeof value === 'object' && value ? Object.values(value).map(lines).join('\n') : String(value)
}
const plain = (value: unknown) => lines(value) || '(없음)'

function changes({ before, data, images }: Review) {
  if (!before) return el('p', {}, '처음 올린 앱입니다.')
  const keys = (Object.keys(NAMES) as (keyof Draft)[]).filter((key) => JSON.stringify(before[key] ?? []) !== JSON.stringify(data[key] ?? []))
  const pictures = [images.glasses && '안경 화면 그림이 바뀌었습니다.', images.phone && '폰 화면 그림이 바뀌었습니다.'].filter((text) => text !== false)
  if (!keys.length && !pictures.length) return el('p', {}, '공개된 내용과 같습니다.')
  return el(
    'div',
    {},
    ...pictures.map((text) => el('p', {}, text)),
    ...keys.map((key) => el('div', { className: 'change' }, el('h3', {}, NAMES[key]), el('div', {}, el('b', {}, '공개된 내용'), el('p', {}, plain(before[key] ?? ''))), el('div', {}, el('b', {}, '바꿀 내용'), el('p', {}, plain(data[key] ?? ''))))),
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
    el('div', { className: 'actions' }, twice('앱 내리기', '한 번 더 누르면 앱과 기록을 지웁니다(되돌릴 수 없음)', () => send('DELETE', `apps/${app.id}`), refresh)),
  )
}

const refresh = () => location.reload()
const rows = (items: HTMLElement[], empty: string) => (items.length ? el('ul', { className: 'rows' }, ...items) : el('p', { className: 'empty' }, empty))
const lost = () => el('p', { role: 'alert' }, '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.')
const button = (label: string, action: () => Promise<Answer>) => twice(label, `한 번 더 누르면 ${label}`, action, refresh)

async function waiting() {
  const items = await read<Review[]>('review')
  if (!items) return [lost()]
  return [rows(items.map((one) => el('li', {}, el('h3', {}, el('a', { href: `manage?id=${one.id}` }, one.data.name)), el('p', {}, `${one.login} 님 · ${one.before ? '고친 앱' : '새 앱'}`))), '기다리는 앱이 없습니다.')]
}

/** 같은 앱의 신고는 묶어서 한 번에 처리한다. */
function reported(list: Report[]) {
  const [{ id, name, builtIn, hidden }] = list
  const close = (status: 'done' | 'dismissed') => () => send('PUT', `reports/${id}`, { status })
  return el(
    'li',
    {},
    el('h3', {}, hidden ? name : el('a', { href: `app?id=${id}` }, name)),
    builtIn && el('p', { className: 'small' }, '사이트에 처음부터 있던 앱입니다. 화면에서 내릴 수 없고 코드에서 고쳐야 합니다.'),
    hidden && el('p', { className: 'small' }, '지금은 목록에 보이지 않는 앱입니다.'),
    el('ul', {}, ...list.map((item) => el('li', {}, `${item.reason}${item.detail && ` · ${item.detail}`} (${item.login}, ${day(item.at)})`))),
    el(
      'div',
      { className: 'actions' },
      button('처리 완료', close('done')),
      button('신고 기각', close('dismissed')),
      !builtIn && twice('앱 내리기', '한 번 더 누르면 앱과 기록을 지웁니다(되돌릴 수 없음)', () => send('DELETE', `apps/${id}`), refresh),
    ),
  )
}

async function reports() {
  const items = await read<Report[]>('reports')
  if (!items) return [lost()]
  const groups = new Map<string, Report[]>()
  for (const item of items) groups.set(item.id, [...(groups.get(item.id) ?? []), item])
  return [rows([...groups.values()].map(reported), '처리할 신고가 없습니다.')]
}

function member({ id, login, github, joined, seen, apps, banned, left, admin }: Member) {
  const reason = el('input', { type: 'text', maxLength: 300, id: `ban-${id}` })
  const set = (ban: boolean) => () => send('POST', `members/${id}`, { ban, reason: reason.value })
  return el(
    'li',
    {},
    el('h3', {}, login),
    github !== null && el('p', { className: 'small' }, `GitHub ${github}`),
    el('p', {}, left ? '계정은 지웠고 정지 기록만 남아 있습니다.' : `가입 ${day(joined)} · 최근 로그인 ${day(seen)} · 공개한 앱 ${apps}개`),
    admin && el('p', { className: 'small' }, '관리자'),
    banned !== null && el('p', {}, `정지됨: ${banned}`),
    banned !== null && el('div', { className: 'actions' }, button('정지 해제', set(false))),
    banned === null && !admin && el('div', { className: 'field' }, el('label', { htmlFor: reason.id }, '정지 사유'), reason),
    banned === null && !admin && el('div', { className: 'actions' }, button('이용 정지', set(true))),
  )
}

async function members() {
  const params = new URLSearchParams(location.search)
  const query = params.get('q') ?? ''
  const page = Number(params.get('page')) || 0
  const found = await read<Members>(`members?${new URLSearchParams({ q: query, page: String(page) })}`)
  if (!found) return [lost()]
  const to = (next: number) => `manage?${new URLSearchParams({ tab: 'members', q: query, page: String(next) })}`
  const search = el(
    'form',
    { action: 'manage', role: 'search' },
    el('input', { type: 'hidden', name: 'tab', value: 'members' }),
    el('div', { className: 'field' }, el('label', { htmlFor: 'member-q' }, '닉네임이나 GitHub 아이디로 찾기'), el('input', { type: 'search', name: 'q', id: 'member-q', value: query })),
    el('div', { className: 'actions' }, el('button', { type: 'submit', className: 'button second' }, '찾기')),
  )
  return [
    search,
    el('p', { className: 'small' }, '정지하면 올린 앱이 목록에서 숨겨지고, 올리기·고치기·즐겨찾기·신고·리뷰·의견을 할 수 없습니다. 쓴 리뷰도 숨겨집니다.'),
    rows(found.list.map(member), '회원이 없습니다.'),
    el('div', { className: 'actions' }, page > 0 && el('a', { className: 'button second', href: to(page - 1) }, '이전'), found.more && el('a', { className: 'button second', href: to(page + 1) }, '다음')),
  ]
}

async function apps(state: State) {
  const shared = await loadShared()
  if (!shared) return [lost()]
  return [rows(shared.map((app) => sharedRow(app, state)), '다른 사람이 올린 앱이 아직 없습니다.')]
}

async function logs() {
  const items = await read<LogEntry[]>('log')
  if (!items) return [lost()]
  return [rows(items.map((item) => el('li', {}, el('h3', {}, `${item.action} · ${item.target}`), el('p', {}, `${day(item.at)}${item.reason && ` · ${item.reason}`}`))), '아직 기록이 없습니다.')]
}

function answerRow({ id, login, kind, body, at, reply, replied }: Feedback) {
  const text = el('textarea', { id: `reply-${id}`, rows: 3, maxLength: 1000, value: reply })
  return el(
    'li',
    {},
    el('h3', {}, kind),
    el('p', { className: 'small' }, `${login} · ${day(at)} · ${replied ? '답함' : '답 기다림'}`),
    el('p', { className: 'said' }, body),
    el('div', { className: 'field' }, el('label', { htmlFor: text.id }, '답'), text),
    el('div', { className: 'actions' }, button(replied ? '답 고치기' : '답 보내기', () => send('PUT', `feedback/${id}`, { reply: text.value }))),
  )
}

async function answers() {
  const items = await read<Feedback[]>('feedback?all')
  if (!items) return [lost()]
  return [rows(items.map(answerRow), '받은 의견이 없습니다.')]
}

function inviteRow({ id, login, email, at }: InviteRequest) {
  const close = (label: string, sent: boolean) => twice(label, '한 번 더 누르면 이메일을 지웁니다', () => send('PUT', `invites/${id}`, { sent }), () => location.reload())
  return el('li', {}, el('h4', {}, email), el('p', { className: 'small' }, `${login} · ${day(at)}`), el('div', { className: 'actions' }, close('초대 보냈음', true), close('주소 다시 받기', false)))
}

async function invitations() {
  const items = await read<InviteRequest[]>('invites')
  if (!items) return [lost()]
  if (!items.length) return [el('p', { className: 'empty' }, '기다리는 초대 요청이 없습니다.')]
  return [
    el('p', {}, 'Even Hub에서 직접 초대한 뒤 "초대 보냈음"을 누르세요. 이 단추는 메일을 보내지 않고, 누르면 이메일이 지워집니다.'),
    ...[...new Set(items.map((item) => item.app))].flatMap((app) => {
      const same = items.filter((item) => item.app === app)
      return [el('h3', {}, `${same[0].name} ${same.length}`), el('ul', { className: 'rows' }, ...same.map(inviteRow))]
    }),
  ]
}

const TABS = { review: ['승인 대기', waiting], reports: ['신고', reports], feedback: ['의견', answers], invites: ['초대 요청', invitations], members: ['회원', members], apps: ['올린 앱', apps], log: ['기록', logs] } as const

async function load(state: State) {
  const params = new URLSearchParams(location.search)
  const id = params.get('id')
  let gone = false
  if (id) {
    const items = await read<Review[]>('review')
    if (!items) return $('#manage').replaceChildren(lost())
    const item = items.find((one) => one.id === id)
    if (item) return show(item)
    gone = true
  }
  const asked = params.get('tab') as keyof typeof TABS
  const tab = Object.hasOwn(TABS, asked) ? asked : 'review'
  const counts: Partial<Record<keyof typeof TABS, number>> = { review: state.pending, reports: state.reports, feedback: state.feedback, invites: state.invited }
  const tabs = Object.entries(TABS).map(([key, [label]]) =>
    el('a', { className: 'link', href: `manage?tab=${key}`, ariaCurrent: key === tab ? 'page' : null }, counts[key as keyof typeof TABS] ? `${label} ${counts[key as keyof typeof TABS]}` : label),
  )
  const body = await TABS[tab][1](state)
  $('#manage').replaceChildren(
    ...(gone ? [el('p', {}, '이미 처리했거나 취소된 신청입니다.')] : []),
    el('nav', { className: 'tabs', ariaLabel: '관리 메뉴' }, ...tabs),
    el('h2', {}, TABS[tab][0]),
    ...body,
  )
}

let opened = false
connect((state) => {
  if (!state?.me?.admin) {
    const text = !state ? '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.' : state.me ? '관리자만 볼 수 있습니다.' : '관리자로 로그인해 주세요.'
    return $('#manage').replaceChildren(el('p', {}, text))
  }
  // 다시 그리면 적던 사유가 지워진다. 무언가 처리한 뒤에는 화면을 새로 연다.
  if (opened) return
  opened = true
  load(state)
})

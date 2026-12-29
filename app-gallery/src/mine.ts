import { connect, loginLink, read, send, twice } from './account.ts'
import { BUILT_IN, loadShared } from './catalog.ts'
import { $, el, setParams, starRow } from './dom.ts'
import { createPasskey, supported } from './passkey.ts'
import { proof } from './password.ts'
import { day, type Mine, type MyReview, type Submission } from './state.ts'

const sent = new URLSearchParams(location.search).has('sent')
if (sent) setParams({ sent: '' })
$('#sent').hidden = !sent

let banned: string | null = null
let github: string | null = null
let linkable = false
let favorites: string[] = []
let name = ''

function row(id: string, app: Mine['apps'][number] | undefined, submission: Submission | undefined) {
  const { data } = (submission ?? app)!
  const states = [
    app && (app.hidden ? 'GitHub 아이디가 바뀌어 내려 두었습니다. 고치기에서 주소를 새 아이디로 바꿔 다시 보내 주세요.' : '공개 중입니다.'),
    submission?.status === 'pending' && (app && !app.hidden ? '고친 내용은 승인을 기다리고 있습니다. 승인될 때까지 예전 내용이 보입니다.' : '승인을 기다리고 있습니다.'),
    submission?.status === 'rejected' && `고쳐 달라는 답을 받았습니다: ${submission.reason}`,
  ].filter((text) => typeof text === 'string')
  return el(
    'li',
    {},
    el('h3', {}, data.name),
    ...states.map((text) => el('p', {}, text)),
    el(
      'div',
      { className: 'actions' },
      app && !app.hidden && el('a', { className: 'button second', href: `app?id=${id}` }, '공개된 화면 보기'),
      el('a', { className: 'button second', href: `submit?id=${id}` }, '고치기'),
      submission && twice(app ? '고친 내용 취소하기' : '신청 취소하기', '한 번 더 누르면 지웁니다', () => send('DELETE', `submissions/${id}`), load),
      app && twice('앱 내리기', '한 번 더 누르면 앱과 기록을 지웁니다(되돌릴 수 없음)', () => send('DELETE', `apps/${id}`), load),
    ),
  )
}

const appLink = (id: string, name: string, hash = '') => el('a', { className: 'link', href: `app?id=${encodeURIComponent(id)}${hash}` }, name)

/** 즐겨찾기한 앱. shared가 null이면 올라온 앱의 이름을 받지 못한 것이다. */
function favoriteRows(shared: Awaited<ReturnType<typeof loadShared>>) {
  if (!favorites.length) return el('p', { className: 'empty' }, '아직 즐겨찾기한 앱이 없습니다.')
  const all = [...BUILT_IN, ...(shared ?? [])]
  return el(
    'ul',
    { className: 'rows' },
    ...favorites.map((id) => {
      const app = all.find((item) => item.id === id)
      if (app) return el('li', {}, appLink(id, app.name))
      return el('li', {}, el('p', {}, shared ? '지금 볼 수 없는 앱' : '이름을 불러오지 못했습니다'), twice('즐겨찾기에서 빼기', '한 번 더 누르면 뺍니다', () => send('DELETE', `favorites/${id}`), () => location.reload()))
    }),
  )
}

function reviewRow({ app, name, stars, body, at }: MyReview) {
  return el(
    'li',
    {},
    el('p', {}, name ? el('b', {}, name) : '지금 볼 수 없는 앱'),
    el('p', {}, starRow(stars), ` ${day(at)}`),
    body !== '' && el('p', { className: 'said' }, body),
    el('div', { className: 'actions' }, name !== null && el('a', { className: 'button second', href: `app?id=${encodeURIComponent(app)}#ratings` }, '리뷰 고치기'), twice('리뷰 지우기', '한 번 더 누르면 지웁니다', () => send('DELETE', `ratings/${app}`), load)),
  )
}

/** 비밀번호를 정하거나 바꾼다. 패스키나 GitHub로 가입한 사람은 여기에서 처음 정한다. */
function passwordForm() {
  const field = (id: string, label: string, autocomplete: AutoFill, required: boolean) => {
    const input = el('input', { id, type: 'password', autocomplete, required, minLength: 8, maxLength: 100 })
    return { input, box: el('div', { className: 'field' }, el('label', { htmlFor: id }, label), input) }
  }
  const now = field('current', '지금 비밀번호 (처음 정하면 비워 두세요)', 'current-password', false)
  const next = field('next', '새 비밀번호 (8자 이상)', 'new-password', true)
  const note = el('p', { role: 'status' })
  const save = el('button', { className: 'button second' }, '비밀번호 저장')
  // 브라우저의 암호 저장이 닉네임과 짝을 지을 수 있게 둔다.
  const who = el('input', { type: 'text', autocomplete: 'username', value: name, hidden: true })
  const form = el('form', {}, who, now.box, next.box, el('div', { className: 'actions' }, save), note)
  form.onsubmit = async (event) => {
    event.preventDefault()
    save.disabled = true
    note.textContent = '저장하는 중입니다'
    const { ok, error } = await send('POST', 'password', { proof: await proof(name, next.input.value), current: now.input.value ? await proof(name, now.input.value) : undefined })
    save.disabled = false
    if (ok) form.reset()
    note.textContent = ok ? '저장했습니다. 다른 기기의 로그인은 풀렸습니다.' : (error ?? '하지 못했습니다. 잠시 뒤에 다시 해 주세요.')
  }
  return form
}

/** 비밀번호를 정하고, 패스키를 더한다. */
function ways() {
  const note = el('p', { role: 'status' })
  const add = el('button', { type: 'button', className: 'button second' }, '이 기기에 패스키 추가')
  add.onclick = async () => {
    add.disabled = true
    note.textContent = ''
    const { ok, error } = await createPasskey()
    add.disabled = false
    note.textContent = ok ? '패스키를 추가했습니다.' : (error ?? '하지 못했습니다. 잠시 뒤에 다시 해 주세요.')
  }
  return el(
    'section',
    {},
    el('h2', {}, '로그인 수단'),
    passwordForm(),
    github !== null && el('p', {}, `GitHub ${github} 연결됨`),
    el('div', { className: 'actions' }, supported() && add),
    note,
  )
}

async function load() {
  const [mine, shared] = await Promise.all([read<Mine>('mine'), loadShared()])
  if (!mine) return $('#own').replaceChildren(el('p', { role: 'alert' }, '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  const ids = [...new Set([...mine.submissions, ...mine.apps].map((item) => item.id))]
  const rows = ids.map((id) => row(id, mine.apps.find((item) => item.id === id), mine.submissions.find((item) => item.id === id)))
  $('#own').replaceChildren(
    ...(banned ? [el('p', { role: 'alert' }, `이용이 정지되어 올린 앱이 목록에서 숨겨졌고, 새로 올리거나 고칠 수 없습니다. 사유: ${banned}`)] : []),
    el(
      'section',
      {},
      el('h2', {}, '내가 올린 앱'),
      ids.length ? el('ul', { className: 'rows' }, ...rows) : el('p', { className: 'empty' }, '아직 올린 앱이 없습니다.'),
      // 올리려면 GitHub 연결이 먼저라, 연결하지 않았으면 여기에서 바로 하게 한다.
      !github && el('p', {}, '앱을 올리려면 GitHub를 연결해야 합니다.'),
      el('div', { className: 'actions' }, !github && linkable ? loginLink('GitHub 연결', 'button', '', '', '/api/login') : el('a', { className: 'button', href: 'submit' }, '앱 올리기')),
    ),
    el('section', {}, el('h2', {}, '즐겨찾기'), favoriteRows(shared)),
    el('section', {}, el('h2', {}, '내 리뷰'), mine.reviews.length ? el('ul', { className: 'rows' }, ...mine.reviews.map(reviewRow)) : el('p', { className: 'empty' }, '아직 쓴 리뷰가 없습니다.')),
    // 자주 쓰지 않아 접어 둔다.
    el(
      'details',
      { className: 'account' },
      el('summary', {}, '계정 설정: 비밀번호, 패스키, 계정 지우기'),
      ways(),
      el(
        'section',
        { className: 'danger' },
        el('h2', {}, '계정 지우기'),
        el('p', {}, '이 사이트에 저장된 닉네임, 비밀번호, 패스키, GitHub 연결, 즐겨찾기, 올린 앱, 보낸 신고, 리뷰, 의견, 초대 요청을 모두 지웁니다. 정지 기록과 관리 기록은 남습니다. 되돌릴 수 없습니다. 기기에 남은 패스키는 암호 앱에서 지워 주세요.'),
        twice('계정 지우기', '한 번 더 누르면 모두 지웁니다', () => send('DELETE', 'me'), () => location.assign('./')),
      ),
    ),
  )
}

connect((state) => {
  banned = state?.me?.banned ?? null
  name = state?.me?.login ?? ''
  favorites = state?.favorites ?? []
  github = state?.me?.github ?? null
  linkable = state?.login === 'github'
  if (state?.me) load()
  else $('#own').replaceChildren(el('p', {}, state ? '로그인하면 즐겨찾기, 리뷰, 올린 앱을 볼 수 있습니다.' : '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'), ...(state ? [loginLink('로그인', 'button')] : []))
})

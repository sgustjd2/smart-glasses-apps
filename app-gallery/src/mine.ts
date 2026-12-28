import { connect, loginLink, read, send, twice } from './account.ts'
import { $, el, setParams } from './dom.ts'
import type { Mine, Submission } from './state.ts'

const sent = new URLSearchParams(location.search).has('sent')
if (sent) setParams({ sent: '' })
$('#sent').hidden = !sent

let banned: string | null = null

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
    el('h2', {}, data.name),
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

async function load() {
  const mine = await read<Mine>('mine')
  if (!mine) return $('#own').replaceChildren(el('p', { role: 'alert' }, '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  const ids = [...new Set([...mine.submissions, ...mine.apps].map((item) => item.id))]
  const rows = ids.map((id) => row(id, mine.apps.find((item) => item.id === id), mine.submissions.find((item) => item.id === id)))
  $('#own').replaceChildren(
    ...(banned ? [el('p', { role: 'alert' }, `이용이 정지되어 올린 앱이 목록에서 숨겨졌고, 새로 올리거나 고칠 수 없습니다. 사유: ${banned}`)] : []),
    ids.length ? el('ul', { className: 'rows' }, ...rows) : el('p', {}, '아직 올린 앱이 없습니다.'),
    el('p', {}, el('a', { className: 'button', href: 'submit' }, '앱 올리기')),
    el(
      'section',
      { className: 'danger' },
      el('h2', {}, '계정 지우기'),
      el('p', {}, '이 사이트에 저장된 GitHub 번호와 아이디, 즐겨찾기, 올린 앱, 보낸 신고, 리뷰, 의견을 모두 지웁니다. 정지 기록과 관리 기록은 남습니다. 되돌릴 수 없습니다. GitHub 계정은 그대로입니다.'),
      twice('계정 지우기', '한 번 더 누르면 모두 지웁니다', () => send('DELETE', 'me'), () => location.assign('./')),
    ),
  )
}

connect((state) => {
  banned = state?.me?.banned ?? null
  if (state?.me) load()
  else $('#own').replaceChildren(el('p', {}, state?.login ? '로그인하면 올린 앱을 볼 수 있습니다.' : '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'), ...(state?.login ? [loginLink('로그인', 'button')] : []))
})

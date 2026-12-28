// 앱 상세의 리뷰
import { loginLink, read, send, twice } from './account.ts'
import { el } from './dom.ts'
import { day, rated, type Rating, type Ratings, type State } from './state.ts'

const stars = (count: number) => '★'.repeat(count) + '☆'.repeat(5 - count)

function item(rating: Rating, admin: boolean, id: string, again: () => void) {
  return el(
    'li',
    {},
    el('p', {}, el('span', { className: 'stars', role: 'img', ariaLabel: `5점 만점에 ${rating.stars}점` }, stars(rating.stars)), ` ${rating.login}${rating.mine ? ' (나)' : ''} · ${day(rating.at)}`),
    rating.body !== '' && el('p', { className: 'said' }, rating.body),
    el(
      'div',
      { className: 'actions' },
      rating.mine && twice('내 리뷰 지우기', '한 번 더 누르면 지웁니다', () => send('DELETE', `ratings/${id}`), again),
      admin && !rating.mine && twice('리뷰 삭제(관리자)', '한 번 더 누르면 지웁니다', () => send('DELETE', `comments/${rating.id}`), again),
    ),
  )
}

function form(id: string, mine: Rating | undefined, again: () => void) {
  const radios = [1, 2, 3, 4, 5].map((n) => el('input', { type: 'radio', name: 'stars', value: String(n), checked: mine?.stars === n, autocomplete: 'off' }))
  const text = el('textarea', { id: 'rating-body', rows: 3, maxLength: 500, value: mine?.body ?? '' })
  const submit = el('button', { type: 'submit', className: 'button' }, mine ? '리뷰 고치기' : '리뷰 올리기')
  const message = el('p', { role: 'alert', className: 'small' })
  const box = el(
    'form',
    { className: 'write' },
    el('fieldset', {}, el('legend', {}, '별점'), ...radios.map((radio, i) => el('label', {}, radio, `${i + 1}점`))),
    el('div', { className: 'field' }, el('label', { htmlFor: text.id }, '리뷰', el('span', { className: 'small' }, ' (선택, 닉네임과 함께 공개됩니다)')), text),
    el('div', { className: 'actions' }, submit),
    message,
  )
  box.onsubmit = async (event) => {
    event.preventDefault()
    const chosen = radios.find((radio) => radio.checked)
    if (!chosen) {
      message.textContent = '별점을 골라 주세요.'
      return radios[0].focus()
    }
    submit.disabled = true
    const { ok, error } = await send('PUT', `ratings/${id}`, { stars: Number(chosen.value), body: text.value })
    submit.disabled = false
    if (ok) return again()
    message.textContent = error ?? '올리지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'
  }
  return box
}

/** box에 리뷰를 그린다. 올리거나 지우면 다시 받는다. */
export async function drawRatings(box: HTMLElement, id: string, state: State | null) {
  const found = await read<Ratings>(`ratings/${id}`)
  if (!found) return box.replaceChildren(el('h2', {}, '리뷰'), el('p', { role: 'alert' }, '지금은 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  const { list, write, maker, admin } = found
  const again = () => void drawRatings(box, id, state)
  const average = list.length ? { n: list.length, average: list.reduce((sum, one) => sum + one.stars, 0) / list.length } : undefined
  const nodes = [
    el('h2', {}, '리뷰'),
    el('p', { className: 'small', role: 'status' }, rated(average) || '아직 리뷰가 없습니다.'),
    write && form(id, list.find((one) => one.mine), again),
    maker && el('p', { className: 'small' }, '내가 만든 앱에는 별점을 줄 수 없습니다.'),
    !state?.me && Boolean(state) && el('p', {}, loginLink('로그인하고 리뷰 쓰기', 'button second', '', '#ratings')),
    list.length > 0 && el('ul', { className: 'rows' }, ...list.map((one) => item(one, admin, id, again))),
  ]
  box.replaceChildren(...nodes.filter((node) => node !== false))
}

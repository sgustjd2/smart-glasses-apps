import { connect } from './account.ts'
import { BUILT_IN, loadShared } from './catalog.ts'
import { $, el } from './dom.ts'
import { appIcon } from './icons.ts'
import { rank, scores, sortApps } from './search.ts'
import type { State } from './state.ts'

const BOARDS = [
  ['downloads', '받기 누른 순', '설치한 수가 아니라 받는 링크를 누른 사람의 수입니다.'],
  ['favorites', '즐겨찾기 순', '로그인한 사람이 즐겨찾기에 넣은 수입니다.'],
  ['rating', '평점 순', '리뷰의 평균 별점이고, 괄호 안은 리뷰 수입니다.'],
] as const

let state: State | null | undefined
let apps = BUILT_IN
/** 좁은 화면에서 보는 순위 하나 */
let shown: string = BOARDS[0][0]

function tabs() {
  return el(
    'div',
    { className: 'board-tabs', role: 'group', ariaLabel: '순위 종류' },
    ...BOARDS.map(([key, title]) => {
      const button = el('button', { type: 'button', ariaPressed: String(key === shown) }, title)
      button.onclick = () => {
        shown = key
        draw()
        $<HTMLButtonElement>('.board-tabs [aria-pressed="true"]').focus()
      }
      return button
    }),
  )
}

function draw() {
  if (state === undefined) return
  if (!state) return $('#ranking').replaceChildren(el('p', { role: 'alert' }, '지금은 순위를 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'))
  const counts = scores(state)
  $('#ranking').replaceChildren(
    tabs(),
    ...BOARDS.map(([key, title, note]) => {
      const top = sortApps(apps, counts, key).filter((app) => counts[app.id]?.[key]).slice(0, 10)
      return el(
        'section',
        { className: key === shown ? 'board' : 'board other' },
        el('h2', {}, title),
        el('p', { className: 'small' }, note),
        top.length
          ? el(
              'ol',
              {},
              ...top.map((app) =>
                el(
                  'li',
                  {},
                  el(
                    'a',
                    { href: `app?id=${encodeURIComponent(app.id)}` },
                    el('b', {}, `${rank(apps, counts, key, app)}위`),
                    appIcon(app),
                    el('span', {}, app.name),
                    el('span', { className: 'small' }, key === 'rating' ? `${state!.stars[app.id].average.toFixed(1)} (${state!.stars[app.id].n})` : String(counts[app.id][key])),
                  ),
                ),
              ),
            )
          : el('p', { className: 'empty' }, '아직 순위가 없습니다.'),
      )
    }),
    ...(apps.some((app) => BOARDS.some(([key]) => counts[app.id]?.[key])) ? [] : [el('p', {}, el('a', { className: 'button', href: './' }, '앱 둘러보기'))]),
  )
}

connect((next) => {
  state = next
  draw()
})
loadShared().then((shared) => {
  if (!shared?.length) return
  apps = [...BUILT_IN, ...shared]
  draw()
})

// 폰 화면. 종류를 고르고 가까운 곳 열 곳을 본다.
import { distanceText, type At, type Data, KINDS, nearest } from './places.ts'
import { type GlassesView } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}

export function createPhone({ choose, refresh }: { choose: (kind: number) => void; refresh: () => void }) {
  const select = $<HTMLSelectElement>('kind')
  select.append(...KINDS.map((k, i) => new Option(k.name, String(i))))
  // 고른 뒤에는 초점을 푼다. 초점이 남으면 안경에서 바꾼 것이 목록에 안 보인다.
  select.addEventListener('change', () => { select.blur(); choose(Number(select.value)) })
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''

  return {
    render(kind: number, data: Data | null, at: At | null, view: GlassesView) {
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      if (document.activeElement !== select) select.value = String(kind)
      if (data) setText('date', `장소 자료 기준일: ${data.date}`)
      const key = `${kind} ${data?.date} ${at?.latitude} ${at?.longitude}`
      if (key === shown) return
      shown = key
      $('list').replaceChildren(...(data && at ? nearest(data, kind, at, 10) : []).map((p) => {
        const li = document.createElement('li')
        const meta = `${p.direction} ${distanceText(p.meters)}${p.customers ? ' · 손님용' : ''}`
        li.append(Object.assign(document.createElement('div'), { textContent: p.name }), Object.assign(document.createElement('div'), { textContent: meta, className: 'note' }))
        return li
      }))
    },
  }
}

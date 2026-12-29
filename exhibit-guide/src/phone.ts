// 폰 화면. 전시 안내 글을 붙여넣고, 평면도 위를 눌러 전시물의 자리를 찍는다.
import { MAP_HEIGHT, MAP_WIDTH } from './device.ts'
import { drawMap } from './map.ts'
import { BLANK, planOf } from './plan.ts'
import { type AppState, type Exhibit, parseTour, type Point, setText as withText } from './tour.ts'
import { type GlassesView, mapOf } from './view.ts'

type Host = { getState(): AppState; getList(): Exhibit[]; commit(next: AppState): Promise<boolean> }

const TEXT_MAX = 30_000
const EXAMPLE = `[1층]
1. 달항아리
조선 18세기. 둥근 위아래를 따로 빚어 이어 붙여서 가운데가 살짝 비뚤어져 있습니다. 그 비뚤어진 모양이 보름달을 닮았다고 해서 붙은 이름입니다.
2. 청자 매병
고려 12세기. 구름과 학 무늬를 새기고 흰 흙을 채워 넣었습니다.
3. 금동 불상
삼국 시대. 오른손을 뺨에 대고 생각에 잠긴 모습입니다.

[2층]
4. 산수화 병풍
조선 후기. 여덟 폭에 사계절을 두 폭씩 담았습니다.
5. 나전 상자
조개껍데기를 얇게 갈아 꽃과 새를 붙였습니다.`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 한 줄씩 그린다. 줄마다 [글, 모양]이다. 내용이 같으면 다시 그리지 않는다 */
function setLines(id: string, lines: [string, string][]) {
  const el = $(id)
  const key = JSON.stringify(lines)
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...lines.map(([text, className]) => Object.assign(document.createElement('div'), { textContent: text, className })))
}
const nameOf = (x: Exhibit) => `${x.no}. ${x.title}`

export function createPhone(host: Host) {
  const textInput = $<HTMLTextAreaElement>('text')
  const saveButton = $<HTMLButtonElement>('save')
  const pick = $<HTMLSelectElement>('pick')
  const file = $<HTMLInputElement>('file')
  const lines = $<HTMLInputElement>('lines')
  const board = $<HTMLCanvasElement>('board')
  /** 고른 평면도 사진. 저장하지 않으므로 앱을 닫으면 사라진다 */
  const photos = new Map<string, HTMLImageElement>()
  let shown = ''

  function open(id: 'home' | 'editor' | 'placer') {
    for (const x of ['home', 'editor', 'placer']) $(x).hidden = x !== id
    scrollTo(0, 0)
  }

  // 전시 글
  function preview() {
    const list = parseTour(textInput.value)
    const tooLong = textInput.value.length > TEXT_MAX
    const areas = new Set(list.map((x) => x.area).filter(Boolean))
    setText('editor-status', tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.`
      : list.length ? `전시 ${list.length}개를 읽었습니다.${areas.size ? ` 층이나 전시실은 ${areas.size}곳입니다.` : ''}` : textInput.value.trim() ? '전시를 찾지 못했습니다. 이름 앞에 1. 처럼 번호를 붙여 주세요.' : '')
    saveButton.disabled = tooLong || (!list.length && textInput.value.trim() !== '')
    $('found').replaceChildren(...list.map((x) => {
      const li = document.createElement('li')
      li.textContent = `${x.area ? `${x.area} · ` : ''}${nameOf(x)}`
      return li
    }))
  }
  $('edit').addEventListener('click', () => { textInput.value = host.getState().text; preview(); open('editor') })
  textInput.addEventListener('input', preview)
  $('example').addEventListener('click', () => { textInput.value = EXAMPLE; preview() })
  $('cancel').addEventListener('click', () => open('home'))
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true
    const ok = await host.commit(withText(host.getState(), textInput.value))
    saveButton.disabled = false
    if (ok) open('home')
    else setText('editor-status', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  })

  // 자리 찍기
  const target = () => host.getList()[Number(pick.value)]
  const draw = () => {
    const x = target()
    if (!x) return
    const s = host.getState()
    const photo = photos.get(x.area)
    const plan = s.plans[x.area] ?? BLANK
    // 사진이 있으면 사진 위에, 없으면 약도 크기의 빈 판 위에 찍는다.
    const ratio = photo ? photo.naturalHeight / photo.naturalWidth : plan.h / plan.w
    board.width = 1000
    board.height = Math.round(1000 * ratio)
    const g = board.getContext('2d')!
    if (photo) g.drawImage(photo, 0, 0, board.width, board.height)
    else {
      g.fillStyle = '#323232'
      g.fillRect(0, 0, board.width, board.height)
    }
    for (const other of host.getList().filter((o) => o.area === x.area)) {
      const p = s.points[other.key]
      if (!p) continue
      const on = other === x
      g.beginPath()
      g.arc(p.x * board.width, p.y * board.height, 32, 0, Math.PI * 2)
      g.fillStyle = on ? '#fff' : '#222'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = on ? '#222' : '#fff'
      g.stroke()
      g.fillStyle = on ? '#000' : '#fff'
      g.font = '700 34px sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(other.no, p.x * board.width, p.y * board.height)
    }
    setText('place-guide', `${x.area ? `${x.area}에서 ` : ''}‘${x.title}’ 자리를 누르세요.`)
    setText('photo', photo ? '다른 사진 고르기' : `${x.area ? `${x.area} ` : ''}평면도 사진 고르기`)
    $('lines-box').hidden = !photo
    lines.checked = !!plan.lines
    $<HTMLButtonElement>('clear').disabled = !s.points[x.key]
    const map = mapOf(s, host.getList(), Number(pick.value))
    $('map-preview').hidden = !map
    if (map) drawMap($<HTMLCanvasElement>('map').getContext('2d')!, map)
  }
  const put = (point: Point | null) => {
    const s = host.getState()
    const points = { ...s.points }
    if (point) points[target().key] = point
    else delete points[target().key]
    return host.commit({ ...s, points })
  }
  $('place').addEventListener('click', () => {
    const { points } = host.getState()
    pick.replaceChildren(...host.getList().map((x, i) => new Option(`${x.area ? `${x.area} · ` : ''}${nameOf(x)}`, String(i))))
    pick.value = String(Math.max(0, host.getList().findIndex((x) => !points[x.key])))
    setText('place-status', '')
    open('placer')
    draw()
  })
  pick.addEventListener('change', draw)
  board.addEventListener('click', (e) => {
    const box = board.getBoundingClientRect()
    const x = target()
    void put({ x: Math.round(((e.clientX - box.left) / box.width) * 1000) / 1000, y: Math.round(((e.clientY - box.top) / box.height) * 1000) / 1000 })
    // 다음에 찍을 것으로 넘어간다. 약도 미리보기는 방금 찍은 것을 보여 준다.
    const map = mapOf(host.getState(), host.getList(), Number(pick.value))
    const next = host.getList().findIndex((o, i) => i > Number(pick.value) && !host.getState().points[o.key])
    setText('place-status', `‘${x.title}’ 자리를 찍었습니다.${next < 0 ? ' 모두 찍었으면 완료를 누르세요.' : ''}`)
    if (next >= 0) pick.value = String(next)
    draw()
    if (map) { $('map-preview').hidden = false; drawMap($<HTMLCanvasElement>('map').getContext('2d')!, map) }
  })
  $('clear').addEventListener('click', () => { void put(null); setText('place-status', '자리를 지웠습니다.'); draw() })
  $('done').addEventListener('click', () => open('home'))
  $('photo').addEventListener('click', () => file.click())
  const savePlan = (area: string, on: boolean) => {
    const photo = photos.get(area)!
    const plan = planOf(photo, photo.naturalWidth, photo.naturalHeight)
    const s = host.getState()
    void host.commit({ ...s, plans: { ...s.plans, [area]: on ? plan : { ...plan, lines: '' } } })
    draw()
  }
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0]
    file.value = ''
    if (!chosen) return
    const { area } = target()
    const url = URL.createObjectURL(chosen)
    const image = new Image()
    image.src = url
    try {
      await image.decode()
      photos.set(area, image)
      savePlan(area, true)
      setText('place-status', '')
    } catch { setText('place-status', '사진을 읽지 못했습니다. 다른 사진을 골라 주세요.') }
    URL.revokeObjectURL(url)
  })
  lines.addEventListener('change', () => savePlan(target().area, lines.checked))
  $<HTMLCanvasElement>('map').width = MAP_WIDTH
  $<HTMLCanvasElement>('map').height = MAP_HEIGHT
  $('app').hidden = false

  return {
    render(s: AppState, list: Exhibit[], view: GlassesView) {
      setLines('now', [[view.status, 'sub'], [view.title, 'title'], [view.body, ''], [view.hint.trim(), 'sub']])
      const key = JSON.stringify([s.text, s.points, s.index])
      if (key === shown) return
      shown = key
      const placed = list.filter((x) => s.points[x.key]).length
      setText('edit', list.length ? '전시 글 고치기' : '전시 글 붙여넣기')
      $('place').hidden = !list.length
      setText('placed', !list.length ? '박물관 누리집이나 안내지의 글을 복사해 넣으세요.' : placed ? `${list.length}개 가운데 ${placed}개의 자리를 찍었습니다.` : '자리를 찍으면 안경에 약도가 함께 나옵니다.')
      $('list').replaceChildren(...list.map((x, i) => {
        const li = Object.assign(document.createElement('li'), { className: 'item' })
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'pick'
        b.append(Object.assign(document.createElement('div'), { textContent: `${x.area ? `${x.area} · ` : ''}${nameOf(x)}` }))
        b.setAttribute('aria-pressed', String(i === s.index))
        b.addEventListener('click', () => void host.commit({ ...host.getState(), index: i }))
        li.append(b)
        if (i === s.index) {
          li.setAttribute('aria-current', 'true')
          b.append(Object.assign(document.createElement('div'), { className: 'sub', textContent: '안경에 표시 중' }))
        }
        return li
      }))
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}

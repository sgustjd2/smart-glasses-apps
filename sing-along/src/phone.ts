// 폰 화면. 가사를 넣고, 부를 순서를 정하고, 박자를 맞춘다.
import { parseLyrics } from './lyrics.ts'
import { type AppState, deleteSong, losesTimes, moveSong, readSong, saveSong, setTimes, type Song } from './songs.ts'
import { hasMissing } from './text.ts'
import type { GlassesView } from './view.ts'

type Host = {
  getState(): AppState
  commit(next: AppState): Promise<boolean>
  /** 이 곡의 제목을 안경에 띄운다 */
  choose(id: number): void
}

const TEXT_MAX = 10_000

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, key: string, onClick: () => void, className = 'btn btn-text') {
  const b = el('button', text, className)
  b.type = 'button'
  b.ariaLabel = label
  b.dataset.key = key
  b.addEventListener('click', onClick)
  return b
}

export function createPhone(host: Host) {
  const titleInput = $<HTMLInputElement>('title')
  const textInput = $<HTMLTextAreaElement>('text')
  const saveButton = $<HTMLButtonElement>('save')
  const keepButton = $<HTMLButtonElement>('keep')
  let shown = ''
  let onGlasses: number | null = null
  /** 한 번 더 누르면 지울 곡 */
  let armed: number | null = null
  /** 고치는 중인 곡. 새로 넣으면 null */
  let editing: number | null = null
  let titleTouched = false
  /** 박자를 맞추는 중인 곡과 소절마다 누른 시각 */
  let timing: { id: number; lines: string[]; taps: number[] } | null = null

  function open(id: 'home' | 'editor' | 'timer') {
    for (const x of ['home', 'editor', 'timer']) $(x).hidden = x !== id
    scrollTo(0, 0)
  }

  // 가사 넣기
  function openEditor(id: number | null) {
    const song = host.getState().songs.find((x) => x.id === id)
    editing = id
    titleTouched = !!song
    titleInput.value = song?.title ?? ''
    textInput.value = song?.text ?? ''
    setText('editor-title', song ? '가사 고치기' : '노래 넣기')
    setText('editor-error', '')
    check()
    open('editor')
  }
  function check() {
    const { title, lines, times } = parseLyrics(textInput.value)
    if (!titleTouched) titleInput.value = title.slice(0, 60)
    const tooLong = textInput.value.length > TEXT_MAX
    const parts = [...new Set(lines.map((l) => l.part).filter(Boolean))]
    setText('editor-status', tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.`
      : lines.length ? `${lines.length}소절${parts.length ? ` · ${parts.join(', ')}` : ''}${times ? ' · 시각이 적혀 있어 저절로 넘길 수 있습니다' : ''}` : '')
    const missing = lines.filter((l) => hasMissing(l.text)).length
    const loses = losesTimes(host.getState().songs.find((x) => x.id === editing), textInput.value)
    setText('editor-warning', [
      missing ? `${missing}소절에 안경에 나오지 않는 글자가 있어 ?로 보입니다. 한글이나 영어 발음으로 바꿔 적으세요.` : '',
      loses ? '소절이 바뀌어 저장하면 맞춰 둔 박자가 지워집니다.' : '',
    ].filter(Boolean).join(' '))
    saveButton.disabled = tooLong || !lines.length
  }

  // 박자 맞추기
  function openTiming(song: Song) {
    timing = { id: song.id, lines: parseLyrics(song.text).lines.map((l) => l.text), taps: [] }
    setText('timer-title', song.title)
    setText('timer-error', '')
    $('clear-times').hidden = !song.times
    drawTiming()
    open('timer')
  }
  function drawTiming() {
    if (!timing) return
    const { lines, taps } = timing
    const done = taps.length === lines.length
    setText('timer-count', `${taps.length}/${lines.length}소절`)
    setText('timer-now', taps.length ? lines[taps.length - 1] : '노래를 틀고 기다리세요')
    setText('timer-next', done ? '끝까지 맞췄습니다. 저장하세요.' : lines[taps.length])
    setText('beat', done ? '끝' : '이 소절이 시작될 때 누르기')
    $<HTMLButtonElement>('beat').disabled = done
    $<HTMLButtonElement>('undo').disabled = !taps.length
    keepButton.disabled = !done
  }
  function beat() {
    if (!timing || timing.taps.length === timing.lines.length) return
    timing.taps.push(performance.now())
    drawTiming()
  }

  function drawSongs({ songs }: AppState) {
    $('no-song').hidden = songs.length > 0
    $('songs').replaceChildren(...songs.map((song, i) => {
      const { lines, times } = readSong(song)
      const meta = `${song.id === onGlasses ? '안경에 표시 중 · ' : ''}${lines.length}소절 · ${times ? '저절로 넘기기' : '누를 때마다 넘기기'}`
      const choose = button('', `${song.title}, ${meta}, 안경에 띄우기`, `choose${song.id}`, () => host.choose(song.id), 'pick')
      choose.append(el('div', `${i + 1}. ${song.title}`), el('div', meta, 'sub num'))
      choose.setAttribute('aria-pressed', String(song.id === onGlasses))
      const up = button('위로', `${song.title} 앞 순서로`, `up${song.id}`, () => void host.commit(moveSong(host.getState(), song.id, -1)))
      const down = button('아래로', `${song.title} 뒤 순서로`, `down${song.id}`, () => void host.commit(moveSong(host.getState(), song.id, 1)))
      up.disabled = i === 0
      down.disabled = i === songs.length - 1
      const remove = button(armed === song.id ? '한 번 더 누르면 삭제' : '삭제', `${song.title} 삭제`, `remove${song.id}`, () => {
        if (armed !== song.id) return arm(song.id)
        armed = null
        void host.commit(deleteSong(host.getState(), song.id))
      })
      remove.dataset.armed = ''
      if (armed === song.id) remove.className = 'btn btn-danger'
      const tools = el('div', '', 'tools')
      tools.append(
        button('박자 맞추기', `${song.title} 박자 맞추기`, `time${song.id}`, () => openTiming(song)),
        button('고치기', `${song.title} 가사 고치기`, `edit${song.id}`, () => openEditor(song.id)), up, down, remove)
      const item = el('li', '', 'item stack')
      if (song.id === onGlasses) item.setAttribute('aria-current', 'true')
      item.append(choose, tools)
      return item
    }))
  }

  function draw(s: AppState, song: number | null) {
    onGlasses = song
    const key = JSON.stringify([s, song, armed])
    if (key === shown) return
    shown = key
    // 다시 그려도 누르던 자리를 잃지 않게 한다.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key
    drawSongs(s)
    if (focused) document.querySelector<HTMLElement>(`#songs [data-key="${focused}"]`)?.focus({ preventScroll: true })
  }
  function arm(id: number | null) {
    armed = id
    draw(host.getState(), onGlasses)
  }

  $('new').addEventListener('click', () => openEditor(null))
  $('cancel').addEventListener('click', () => open('home'))
  textInput.addEventListener('input', check)
  titleInput.addEventListener('input', () => { titleTouched = titleInput.value.trim() !== '' })
  saveButton.addEventListener('click', async () => {
    saveButton.disabled = true
    const { state, id } = saveSong(host.getState(), editing, titleInput.value.trim() || '제목 없는 곡', textInput.value)
    // 저장에 실패해 다시 눌러도 같은 곡을 덮어쓴다.
    editing = id
    const ok = await host.commit(state)
    saveButton.disabled = false
    if (ok) open('home')
    else setText('editor-error', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  })

  // 손을 뗄 때가 아니라 닿을 때를 적어야 박자가 맞는다.
  $('beat').addEventListener('pointerdown', beat)
  $('beat').addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return
    e.preventDefault()
    beat()
  })
  $('undo').addEventListener('click', () => { timing?.taps.pop(); drawTiming() })
  $('timer-cancel').addEventListener('click', () => { timing = null; open('home') })
  async function finish(times: number[] | null) {
    if (!timing) return
    if (await host.commit(setTimes(host.getState(), timing.id, times))) { timing = null; open('home') }
    else setText('timer-error', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  }
  keepButton.addEventListener('click', () => { if (timing) void finish(timing.taps.map((t) => Math.round(t - timing!.taps[0]))) })
  $('clear-times').addEventListener('click', () => void finish(null))

  // 다른 곳을 누르면 삭제를 취소한다. pointerdown에서 다시 그리면 누르던 버튼이 사라져 click이 오지 않는다.
  document.addEventListener('click', (e) => {
    if (armed !== null && (e.target as HTMLElement).dataset.armed === undefined) arm(null)
  })
  $('app').hidden = false

  return {
    render: draw,
    /** 안경에 나온 것을 그대로 보인다. 곡이 없으면 아래의 안내가 대신한다 */
    now({ status, body, next, hint }: GlassesView) {
      $('now').hidden = !host.getState().songs.length
      setText('now-status', hint.trim() || status)
      setText('now-body', body)
      setText('now-next', next.trim())
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}

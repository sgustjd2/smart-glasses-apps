// 폰 화면. 레시피를 붙여넣고 고르며, 타이머를 취소한다.
import {
  type AppState, activeTimers, cancelTimer, chooseRecipe, confirmAlarm, deleteRecipe, restart, saveRecipe,
} from './cook.ts'
import { durationText, rangeText } from './duration.ts'
import { parseRecipe } from './recipe.ts'
import { type GlassesView, leftText } from './view.ts'

type Host = { getState(): AppState; commit(next: AppState): Promise<boolean> }

const TEXT_MAX = 10_000
const EXAMPLE = `대파 달걀볶음밥

재료 (1인분)
밥 1공기
달걀 2개
대파 ½대
간장 1큰술

만드는 법
1. 대파를 송송 썰고 달걀을 풀어 둔다.
2. 약불에 기름을 두르고 대파를 2~3분 볶아 향을 낸다.
3. 달걀을 붓고 30초 두었다가 크게 저어 익힌다.
4. 밥과 간장을 넣고 센 불에서 3분 볶는다.`

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, onClick: () => void, className = 'btn') {
  const b = el('button', text, className)
  b.type = 'button'
  b.ariaLabel = label
  b.addEventListener('click', onClick)
  return b
}

export function createPhone(host: Host) {
  const nameInput = $<HTMLInputElement>('name')
  const textInput = $<HTMLTextAreaElement>('text')
  const saveButton = $<HTMLButtonElement>('save')
  let shownList = ''
  let shownTimers = ''
  /** 한 번 더 누르면 지울 레시피 */
  let armed: number | null = null
  /** 고치는 중인 레시피. 새로 쓰면 null */
  let editing: number | null = null
  let nameTouched = false

  function openEditor(id: number | null) {
    const recipe = host.getState().recipes.find((r) => r.id === id)
    editing = id
    nameTouched = !!recipe
    nameInput.value = recipe?.name ?? ''
    textInput.value = recipe?.text ?? ''
    $('home').hidden = true
    $('editor').hidden = false
    setText('editor-title', recipe ? '레시피 고치기' : '레시피 붙여넣기')
    $('example').hidden = !!recipe
    preview()
    scrollTo(0, 0)
  }
  function closeEditor() {
    $('editor').hidden = true
    $('home').hidden = false
    scrollTo(0, 0)
  }

  function preview() {
    const recipe = parseRecipe(textInput.value)
    if (!nameTouched) nameInput.value = recipe.title
    const written = textInput.value.trim() !== ''
    const tooLong = textInput.value.length > TEXT_MAX
    $('preview').hidden = !recipe.steps.length
    setText('editor-status', tooLong ? `글이 너무 깁니다. ${TEXT_MAX.toLocaleString()}자 안으로 줄여 주세요.`
      : written && !recipe.steps.length ? "조리 단계를 찾지 못했습니다. '만드는 법' 아래에 한 줄에 한 단계씩 적어 주세요." : '')
    saveButton.disabled = tooLong || !recipe.steps.length

    $('preview-ingredients').replaceChildren(...recipe.ingredients.map((line) => el('li', line)))
    $('no-ingredients').hidden = recipe.ingredients.length > 0
    $('preview-steps').replaceChildren(...recipe.steps.map((step) => {
      const item = el('li', '')
      item.append(el('p', step.text, 'step'))
      if (step.timers.length) item.append(el('p', `타이머 ${step.timers.map(rangeText).join(', ')}`, 'sub'))
      return item
    }))
    const ranges = recipe.steps.some((s) => s.timers.some((t) => t.until))
    $('range-note').hidden = !ranges
    $('skipped').hidden = !recipe.skipped.length
    $('skipped-lines').replaceChildren(...recipe.skipped.map((line) => el('li', line)))
  }

  function drawRecipes(s: AppState, locked: boolean) {
    const key = JSON.stringify([s.recipes.map((r) => [r.id, r.name]), s.current, locked, armed])
    if (key === shownList) return
    shownList = key
    $('no-recipe').hidden = s.recipes.length > 0
    $('locked').hidden = !locked
    $('recipes').replaceChildren(...s.recipes.map((r) => {
      const shown = r.id === s.current
      const choose = button('', shown ? `${r.name}, 안경에 표시 중, 고르기` : `${r.name} 고르기`, () => void host.commit(chooseRecipe(host.getState(), r.id)), 'pick')
      choose.append(el('div', r.name), ...(shown ? [el('div', '안경에 표시 중', 'sub')] : []))
      choose.setAttribute('aria-pressed', String(r.id === s.current))
      const edit = button('고치기', `${r.name} 고치기`, () => openEditor(r.id), 'btn btn-text')
      const remove = button(armed === r.id ? '한 번 더 누르면 삭제' : '삭제', `${r.name} 삭제`, () => {
        if (armed !== r.id) armed = r.id
        else {
          armed = null
          void host.commit(deleteRecipe(host.getState(), r.id))
        }
        drawRecipes(host.getState(), activeTimers(host.getState()).length > 0)
      }, 'btn btn-text')
      remove.dataset.remove = ''
      if (armed === r.id) remove.className = 'btn btn-danger'
      choose.disabled = locked && r.id !== s.current
      edit.disabled = remove.disabled = locked && r.id === s.current
      const tools = el('div', '', 'tools')
      tools.append(edit, remove)
      const item = el('li', '', 'item stack')
      if (shown) item.setAttribute('aria-current', 'true')
      item.append(choose, tools)
      return item
    }))
  }

  function drawTimers(s: AppState, now: number) {
    const timers = activeTimers(s)
    const texts = timers.map((t) => `${t.step}단계 ${durationText(t.seconds)} · ${t.endAt <= now ? '끝났습니다' : leftText(t.endAt - now)}`)
    const key = JSON.stringify(texts)
    if (key === shownTimers) return
    shownTimers = key
    $('timer-section').hidden = !timers.length
    $('timers').replaceChildren(...timers.map((t, i) => {
      const done = t.endAt <= now
      const item = el('li', '', 'item')
      const main = el('div', '', 'item-main')
      main.append(el('div', done ? '끝났습니다' : leftText(t.endAt - now), 'title num'), el('div', `${t.step}단계 ${durationText(t.seconds)}`, 'sub'))
      item.append(main, button(done ? '닫기' : '취소', `${texts[i]} ${done ? '닫기' : '취소'}`, () => {
        const state = host.getState()
        const target = state.timers.find((x) => x.step === t.step && x.order === t.order && x.endAt === t.endAt)
        if (target) void host.commit(done ? confirmAlarm(state, target, Date.now()) : cancelTimer(state, target))
      }))
      return item
    }))
  }

  $('add').addEventListener('click', () => openEditor(null))
  $('cancel').addEventListener('click', closeEditor)
  $('example').addEventListener('click', () => {
    textInput.value = EXAMPLE
    preview()
  })
  textInput.addEventListener('input', preview)
  nameInput.addEventListener('input', () => { nameTouched = nameInput.value.trim() !== '' })
  saveButton.addEventListener('click', async () => {
    const state = host.getState()
    if (editing !== null && editing === state.current && activeTimers(state).length) {
      return setText('editor-status', '타이머가 도는 레시피는 고칠 수 없습니다. 타이머가 끝난 뒤 저장해 주세요.')
    }
    saveButton.disabled = true
    const ok = await host.commit(saveRecipe(state, editing, nameInput.value.trim() || '이름 없는 레시피', textInput.value))
    saveButton.disabled = false
    if (ok) closeEditor()
    else {
      // 화면에는 들어갔지만 저장되지 않았다. 다시 누르면 같은 레시피를 덮어쓴다.
      editing ??= host.getState().recipes.at(-1)!.id
      setText('editor-status', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
    }
  })
  $('restart').addEventListener('click', () => void host.commit(restart(host.getState())))
  // iOS는 버튼에 포커스를 주지 않으므로 blur 대신 다른 곳을 누르는지 본다.
  const disarm = (e: Event) => {
    const target = e.target as HTMLElement
    if (armed === null || target.dataset.remove !== undefined) return
    // 버튼에 닿자마자 다시 그리면 그 버튼이 사라져 click이 오지 않는다. 버튼은 click이 끝난 뒤에 취소한다.
    if (e.type === 'pointerdown' && target.closest('button')) return
    armed = null
    drawRecipes(host.getState(), activeTimers(host.getState()).length > 0)
  }
  document.addEventListener('pointerdown', disarm)
  document.addEventListener('click', disarm)
  $('app').hidden = false

  /** 안경에 나온 줄을 그대로 보여 준다. 핵심이 아닌 줄은 흐리게 */
  let nowShown = ''
  function drawNow(view: GlassesView) {
    const key = JSON.stringify(view)
    if (key === nowShown) return
    nowShown = key
    const row = (text: string, sub: boolean) => Object.assign(document.createElement('div'), { textContent: text, className: sub ? 'sub' : '' })
    $('now-body').replaceChildren(row(view.hint.trim() || view.status, !view.hintBright),
      ...view.body.split('\n').map((line, i) => row(line, view.focus !== undefined && view.focus !== i)))
  }

  return {
    render(s: AppState, view: GlassesView, now: number) {
      drawNow(view)
      const locked = activeTimers(s).length > 0
      drawTimers(s, now)
      drawRecipes(s, locked)
      $('restart').hidden = locked || (s.card === 0 && !s.timers.length)
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}

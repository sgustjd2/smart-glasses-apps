import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createControl } from './control.ts'
import { type AppState, type Card, cardsOf, parseState } from './cook.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { parseRecipe, type Recipe } from './recipe.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'cookingGuide.v1'

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 레시피를 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '', Date.now())
  let writes: Promise<unknown> = Promise.resolve()
  let recipe: Recipe | null = null
  let cards: Card[] = []
  let readText: string | undefined
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  /** 앞선 저장이 끝난 뒤 저장하고, 성공했는지 알려 준다 */
  function save(next: AppState): Promise<boolean> {
    const json = JSON.stringify(next)
    const result = writes
      .then(() => bridge.setLocalStorage(STORAGE_KEY, json))
      .then((ok) => ok !== false, () => false)
    writes = result
    return result
  }

  function readCurrent() {
    const text = state.recipes.find((r) => r.id === state.current)?.text
    if (text === readText) return
    readText = text
    recipe = text === undefined ? null : parseRecipe(text)
    cards = recipe ? cardsOf(recipe) : []
  }

  function render() {
    readCurrent()
    const now = Date.now()
    const view = glassesView(state, recipe, cards, now)
    glasses?.show(view)
    phone.render(state, view, now)
  }

  function commit(next: AppState): Promise<boolean> {
    if (next === state) return Promise.resolve(true)
    state = next
    const saved = save(next)
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({ getState: () => state, commit })
  const accept = createInputFilter()
  const control = createControl()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    const saved = commit(control(state, recipe, cards, action, now))
    if (action === 'exit') void saved.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') {
      glasses?.invalidate()
      render()
    }
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  // 이 타이머는 다시 그릴 때만 쓴다. 요리 타이머는 저장한 끝나는 시각과 비교한다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(state, recipe, cards, Date.now()))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})

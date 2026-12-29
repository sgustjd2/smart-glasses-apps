import { connect, loginLink, read, send } from './account.ts'
import { imageUrl } from './catalog.ts'
import { detail } from './detail.ts'
import { $, el, lens } from './dom.ts'
import { cleanDraft, DraftError, fromFile, GESTURES, KINDS, needsUrl, toApp, unfinished, type Crop, type Draft, type DraftInstall } from './draft.ts'
import { glassesImage, phoneImage, toBase64 } from './images.ts'
import { pov } from './view.ts'
import { INSTALLS } from './installs.ts'
import type { Mine } from './state.ts'
import { CATEGORIES, type InstallKind } from './types.ts'

const id = new URLSearchParams(location.search).get('id')
let login = ''
let crop: Crop | undefined
let glasses = ''
let phone = ''

const GLASSES = '스마트 안경과 연결된 폰 (예: Even Realities G2와 Even 앱)'
const MENU = '안경 메뉴에서 앱을 엽니다.'
/** 방법마다 처음에 적혀 있는 글. 고쳐서 쓴다. */
const STARTERS: Record<InstallKind, { needs: string[]; steps: string[] }> = {
  hub: { needs: [GLASSES], steps: ['폰의 Even 앱에서 Even Hub를 엽니다.', '앱 이름을 찾아 Install을 누릅니다.', MENU] },
  beta: {
    needs: [GLASSES, '초대 메일을 받을 이메일 주소'],
    steps: ['앱을 만든 사람에게 초대를 부탁합니다. 이메일 주소는 공개 게시판에 적지 마세요.', '초대 메일을 열어 수락합니다.', '폰의 Even 앱에서 Me → Beta tester로 들어가 Install을 누릅니다.', MENU],
  },
  kit: { needs: [GLASSES, '켜 둘 수 있는 컴퓨터'], steps: ['위 링크에서 파일을 받아 압축을 풉니다.', '받은 폴더의 실행 파일을 두 번 누릅니다.', '화면에 나온 QR을 Even 앱의 Scan QR로 찍습니다.'] },
  laptop: { needs: [GLASSES, '폰과 같은 와이파이에 연결한 노트북'], steps: ['위 링크에서 파일을 받아 압축을 풉니다.', '받은 폴더의 실행 파일을 두 번 누릅니다.', '화면에 나온 QR을 Even 앱의 Scan QR로 찍습니다.'] },
  self: { needs: [GLASSES, 'Node.js (https://nodejs.org)'], steps: ['소스를 받아 README의 순서대로 빌드합니다.', '만든 파일을 내 계정에 올려 설치합니다.'] },
  qr: { needs: [GLASSES, 'Even 앱의 개발자 모드'], steps: ['폰의 Even 앱에서 Scan QR을 누릅니다.', '아래 QR을 찍습니다.'] },
}

type Options = { label: string; field: string; hint?: string; optional?: boolean }

/** 이름표, 설명, 칸, 틀렸을 때의 안내를 한 묶음으로 만든다. */
function field({ label, field, hint, optional }: Options, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
  input.id = `f-${field}`
  const described = hint && el('p', { className: 'small', id: `h-${field}` }, hint)
  if (described) input.setAttribute('aria-describedby', described.id)
  const box = el('div', { className: 'field' }, el('label', { htmlFor: input.id }, label, optional && el('span', { className: 'small' }, ' (선택)')), described, input)
  box.dataset.field = field
  return box
}
const textInput = (maxLength: number, props: Partial<HTMLInputElement> = {}) => el('input', { type: 'text', maxLength, autocomplete: 'off', ...props })
const area = (rows: number) => el('textarea', { rows })
const lines = (input: HTMLTextAreaElement) => input.value.split('\n').map((line) => line.trim()).filter(Boolean)
const group = (title: string, ...children: Parameters<typeof el>[2][]) => el('section', {}, el('h2', {}, title), ...children)

const name = textInput(30)
const summary = textInput(60)
const category = el('select', {}, el('option', { value: '' }, '골라 주세요'), ...CATEGORIES.map((item) => el('option', { value: item }, item)))
const version = textInput(20, { placeholder: '0.1.0' })
const source = textInput(300, { type: 'url' })
const glassesFile = el('input', { type: 'file', accept: 'image/png' })
const screen = area(3)
const phoneFile = el('input', { type: 'file', accept: 'image/*' })
const real = el('input', { type: 'checkbox' })
const checked = area(3)
const unchecked = area(3)
const caution = textInput(200)
const gestures = GESTURES.map((gesture) => textInput(100, { ariaLabel: `${gesture} 동작` }))
const usage = area(6)
const changes = area(3)
const privacy = area(3)
const rights = el('input', { type: 'checkbox' })

const installs = KINDS.map((kind) => {
  const on = el('input', { type: 'checkbox' })
  const url = textInput(300, { type: 'url' })
  const needs = area(3)
  const steps = area(5)
  needs.value = STARTERS[kind].needs.join('\n')
  steps.value = STARTERS[kind].steps.join('\n')
  const more = el(
    'div',
    { className: 'more', hidden: true },
    needsUrl(kind) && field({ label: kind === 'qr' ? 'QR에 넣을 주소' : '받는 주소', field: `${kind}-url`, hint: kind === 'qr' ? '내 GitHub Pages에 올린 앱의 주소' : '내 GitHub 저장소의 Releases 주소' }, url),
    field({ label: '준비물', field: `${kind}-needs`, hint: '한 줄에 하나씩' }, needs),
    field({ label: '설치 순서', field: `${kind}-steps`, hint: '한 줄에 한 단계씩' }, steps),
  )
  on.onchange = () => (more.hidden = !on.checked)
  const box = el('div', { className: 'option' }, el('label', { className: 'check' }, on, el('span', {}, el('b', {}, INSTALLS[kind].name), el('span', { className: 'small' }, INSTALLS[kind].condition))), more)
  box.dataset.field = `install-${kind}`
  return { kind, on, url, needs, steps, more, box }
})

const troubles = el('div', { className: 'troubles' })
function addTrouble(problem = '', fix = '') {
  const inputs = [textInput(100, { ariaLabel: '어떤 문제인가요', placeholder: '앱이 안 보여요', value: problem }), textInput(300, { ariaLabel: '어떻게 푸나요', placeholder: 'Even 앱을 완전히 종료했다가 다시 여세요.', value: fix })]
  troubles.append(el('div', { className: 'pair' }, ...inputs))
  return inputs[0]
}
const moreTrouble = el('button', { type: 'button', className: 'button second' }, '문제 하나 더 적기')
moreTrouble.onclick = () => addTrouble().focus()

const glassesPreview = el('div')
const phonePreview = el('div', { className: 'phone' })

/** 양식에 적힌 그대로. 확인은 cleanDraft가 한다. */
const collect = (): Draft => ({
  name: name.value,
  summary: summary.value,
  category: category.value as Draft['category'],
  version: version.value,
  source: source.value,
  screen: { text: screen.value, crop: crop! },
  real: real.checked,
  checked: lines(checked),
  unchecked: lines(unchecked),
  caution: caution.value,
  controls: GESTURES.map((gesture, i): [string, string] => [gesture, gestures[i].value]).filter(([, action]) => action.trim()),
  usage: lines(usage),
  installs: installs.filter((item) => item.on.checked).map(({ kind, url, needs, steps }): DraftInstall => ({ kind, url: url.value, needs: lines(needs), steps: lines(steps) })),
  troubles: [...troubles.children].map((pair) => [...pair.querySelectorAll('input')].map((input) => input.value.trim()) as [string, string]).filter((pair) => pair.some(Boolean)),
  privacy: lines(privacy),
  changes: lines(changes),
})

function fill(draft: Draft) {
  name.value = draft.name
  summary.value = draft.summary
  category.value = draft.category
  version.value = draft.version
  source.value = draft.source
  screen.value = draft.screen.text
  real.checked = draft.real
  checked.value = draft.checked.join('\n')
  unchecked.value = draft.unchecked.join('\n')
  caution.value = draft.caution
  gestures.forEach((input, i) => (input.value = draft.controls.find(([gesture]) => gesture === GESTURES[i])?.[1] ?? ''))
  usage.value = draft.usage.join('\n')
  privacy.value = draft.privacy.join('\n')
  changes.value = draft.changes?.join('\n') ?? ''
  for (const item of installs) {
    const saved = draft.installs.find(({ kind }) => kind === item.kind)
    item.on.checked = Boolean(saved)
    item.more.hidden = !saved
    if (!saved) continue
    item.url.value = saved.url
    item.needs.value = saved.needs.join('\n')
    item.steps.value = saved.steps.join('\n')
  }
  troubles.replaceChildren()
  draft.troubles.forEach(([problem, fix]) => addTrouble(problem, fix))
  if (!draft.troubles.length) addTrouble()
}

function clearErrors() {
  for (const node of document.querySelectorAll('.error')) node.remove()
  for (const node of document.querySelectorAll('[aria-invalid]')) node.removeAttribute('aria-invalid')
}

/** 틀린 칸 옆에 이유를 적고 그 칸으로 간다. */
function showError(message: string, name?: string, extra?: Node) {
  const box = (name && document.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`)) || $('#send')
  // 틀린 칸이 있는 단계를 먼저 연다.
  const at = STEPS.findIndex(({ body }) => body.contains(box))
  if (at >= 0) go(at, false)
  box.append(el('p', { className: 'error', role: 'alert' }, message, extra))
  const input = box.querySelector<HTMLElement>('input, select, textarea, button')
  if (name) input?.setAttribute('aria-invalid', 'true')
  input?.focus({ preventScroll: true })
  box.scrollIntoView({ block: 'center' })
}

/** 고친 내용이 맞으면 돌려주고, 아니면 틀린 곳을 보인다. */
function checkedDraft() {
  clearErrors()
  try {
    const draft = cleanDraft(collect(), login)
    const left = unfinished(draft)
    if (left) return showError("'확인 필요'나 YOUR_REPO가 남아 있습니다. 확인해서 고쳐 주세요.", left)
    return draft
  } catch (error) {
    if (!(error instanceof DraftError)) throw error
    showError(error.message, error.field)
  }
}

function drawGlasses() {
  glassesPreview.replaceChildren(
    ...(glasses && crop
      ? [lens({ glassesImage: glasses, screen: { text: screen.value, crop } }), el('p', { className: 'small' }, '안경 쓴 시점 (풍경은 예시)'), pov(glasses, screen.value)]
      : []),
  )
}
function drawPhone() {
  if (!phone) return phonePreview.replaceChildren()
  const remove = el('button', { type: 'button', className: 'plain' }, '폰 그림 빼기')
  remove.onclick = () => {
    phone = phoneFile.value = ''
    drawPhone()
    phoneFile.focus()
  }
  phonePreview.replaceChildren(el('img', { src: phone, alt: '고른 폰 화면' }), remove)
}

async function useGlasses(file: Blob) {
  const image = await glassesImage(file)
  return () => {
    glasses = image.url
    crop = image.crop
  }
}
async function usePhone(file: Blob) {
  const url = await phoneImage(file)
  return () => void (phone = url)
}

/** 아직 준비 중인 그림. 끝나기 전에는 보내지 않는다. */
const busy = new Set<HTMLInputElement>()
function pick(input: HTMLInputElement, name: string, use: (file: Blob) => Promise<() => void>, clear: () => void, draw: () => void) {
  let turn = 0
  input.onchange = async () => {
    clearErrors()
    // 새로 고르면 예전 그림은 바로 뺀다. 늦게 끝난 앞 그림은 쓰지 않는다.
    const mine = ++turn
    clear()
    draw()
    const file = input.files?.[0]
    if (!file) return void busy.delete(input)
    busy.add(input)
    const result = await use(file).catch((error: Error) => error)
    if (mine !== turn) return
    busy.delete(input)
    if (result instanceof Error) {
      input.value = ''
      return showError(result.message, name)
    }
    result()
    draw()
  }
}
pick(glassesFile, 'glasses', useGlasses, () => {
  glasses = ''
  crop = undefined
}, drawGlasses)
pick(phoneFile, 'phone', usePhone, () => (phone = ''), drawPhone)

// AI가 만든 store.json과 안경 화면 그림을 한 번에 넣으면 칸을 채운다.
const storeFiles = el('input', { type: 'file', accept: '.json,application/json,image/png', multiple: true })
storeFiles.onchange = async () => {
  clearErrors()
  const files = [...(storeFiles.files ?? [])]
  storeFiles.value = ''
  const json = files.find((file) => file.name.toLowerCase().endsWith('.json'))
  const png = files.find((file) => file.type === 'image/png')
  let draft: Draft | undefined
  if (json) {
    try {
      if (json.size > 100_000) throw new Error()
      draft = fromFile(JSON.parse(await json.text()), login)
    } catch {
      return showError('store.json을 읽지 못했습니다. 파일이 JSON 모양인지 확인해 주세요.', 'store')
    }
    const typed = [name, summary, usage, privacy].some((input) => input.value.trim())
    if (typed && !confirm('적은 글을 store.json 내용으로 바꿀까요?')) return
    // 준비물과 순서가 없으면 처음 적혀 있는 글을 둔다.
    for (const install of draft.installs) {
      if (!install.needs.length) install.needs = STARTERS[install.kind].needs
      if (!install.steps.length) install.steps = STARTERS[install.kind].steps
    }
    const keep = real.checked
    fill(draft)
    real.checked = keep
    localStorage.setItem(key(), JSON.stringify(collect()))
  }
  if (png) {
    const chosen = new DataTransfer()
    chosen.items.add(png)
    glassesFile.files = chosen.files
    glassesFile.dispatchEvent(new Event('change'))
  } else drawGlasses()
}

const preview = el('button', { type: 'button', className: 'button second' }, '미리 보기')
const submit = el('button', { type: 'submit', className: 'button' }, '승인 요청 보내기')
const previewBox = el('div', { id: 'preview' })
preview.onclick = () => {
  const draft = checkedDraft()
  if (!draft) return
  const app = toApp('', login, draft, Boolean(phone))
  previewBox.replaceChildren(el('h2', { tabIndex: -1 }, '미리 보기'), detail({ ...app, screen: draft.screen, glassesImage: glasses, phoneImage: phone, maker: login }, true))
  const title = previewBox.querySelector('h2')!
  title.focus({ preventScroll: true })
  title.scrollIntoView()
}

/** 답을 받지 못해 다시 보내도 한 번만 올라가게 하는 번호 */
let requestKey = crypto.randomUUID()
const key = () => `draft:${login}:${id ?? 'new'}`
// 한 번에 한 단계만 보인다. 순서: 그림, 소개, 쓰는 법, 설치, 보내기.
const STEPS: { title: string; keys: (keyof Draft)[]; body: HTMLElement }[] = [
  {
    title: '그림',
    keys: ['screen'],
    body: el(
      'div',
      {},
      group(
        '파일로 채우기',
        field({ label: 'store.json과 안경 화면 그림', field: 'store', hint: '두 파일을 함께 고르면 모든 단계가 채워집니다. 채운 내용은 읽고 확인한 뒤 보내세요.', optional: true }, storeFiles),
        el('p', {}, el('a', { href: 'make#ai' }, 'store.json 만드는 방법')),
      ),
      group(
        '화면',
        field({ label: '안경 화면 그림', field: 'glasses', hint: '시뮬레이터에서 저장한 576×288 PNG' }, glassesFile),
        glassesPreview,
        field({ label: '안경 화면에 나온 글', field: 'screen', hint: '그림을 볼 수 없는 분에게 읽어 줍니다. 그림에 나온 그대로 적어 주세요.' }, screen),
        field({ label: '폰 화면 그림', field: 'phone', hint: '이름이나 주소 같은 개인정보가 보이지 않는 그림을 골라 주세요.', optional: true }, phoneFile),
        phonePreview,
      ),
    ),
  },
  {
    title: '소개',
    keys: ['name', 'summary', 'category', 'version', 'changes', 'source'],
    body: group(
      '앱 소개',
      field({ label: '앱 이름', field: 'name' }, name),
      field({ label: '한 줄 소개', field: 'summary', hint: '무엇을 해 주는지 한 문장으로. 예: 남은 시간과 강의 진도를 봅니다' }, summary),
      field({ label: '분류', field: 'category' }, category),
      field({ label: '버전', field: 'version' }, version),
      field({ label: '소스 주소', field: 'source', hint: '내 아이디로 된 GitHub 저장소만 됩니다. 단체 저장소는 아직 받지 않습니다.' }, source),
      field({ label: '이번에 바뀐 점', field: 'changes', hint: '고쳐 올릴 때 한 줄에 하나씩. 예: 글자를 더 크게 했습니다', optional: true }, changes),
    ),
  },
  {
    title: '쓰는 법',
    keys: ['usage', 'controls', 'caution', 'troubles'],
    body: group(
      '쓰는 방법',
      field({ label: '쓰는 순서', field: 'usage', hint: '한 줄에 한 단계씩' }, usage),
      el('fieldset', { className: 'field' }, el('legend', {}, '안경 조작'), el('p', { className: 'small' }, '쓰지 않는 동작은 비워 두세요.'), ...GESTURES.map((gesture, i) => el('label', { className: 'gesture' }, el('span', {}, gesture), gestures[i]))),
      field({ label: '쓰기 전에 알아야 할 주의', field: 'caution', optional: true }, caution),
      el('fieldset', { className: 'field' }, el('legend', {}, '막힐 때', el('span', { className: 'small' }, ' (선택)')), troubles, moreTrouble),
    ),
  },
  {
    title: '설치',
    keys: ['installs'],
    body: group('설치 방법', el('p', {}, '되는 방법을 모두 골라 주세요.'), el('div', { className: 'options' }, ...installs.map((item) => item.box))),
  },
  {
    title: '보내기',
    keys: ['checked', 'unchecked', 'privacy'],
    body: el(
      'div',
      {},
      group(
        '확인한 것',
        el('label', { className: 'check' }, real, el('span', {}, '실제 안경에서 직접 확인했습니다')),
        field({ label: '확인한 것', field: 'checked', hint: '한 줄에 하나씩. 예: 안경 시뮬레이터' }, checked),
        field({ label: '아직 확인하지 않은 것', field: 'unchecked', hint: '한 줄에 하나씩. 예: 안드로이드 폰', optional: true }, unchecked),
        field({ label: '개인정보', field: 'privacy', hint: '무엇을 저장하고 어디로 보내는지 한 줄에 하나씩. 예: 아무것도 저장하지 않습니다' }, privacy),
      ),
      group(
        '보내기',
        el('p', {}, '관리자가 확인하고 승인하면 공개됩니다. 내 GitHub 아이디가 만든 사람으로 보입니다.'),
        el('div', { id: 'rights' }, el('label', { className: 'check' }, rights, el('span', {}, '내가 만들었거나 공유해도 되는 앱입니다'))),
      ),
    ),
  },
]

let step = 0
const tabs = STEPS.map(({ title }, i) => {
  const tab = el('button', { type: 'button' }, title)
  tab.onclick = () => go(i)
  return tab
})
const back = el('button', { type: 'button', className: 'button second' }, '이전')
const forward = el('button', { type: 'button', className: 'button' }, '다음')
function go(next: number, move = true) {
  step = next
  STEPS.forEach(({ body }, i) => (body.hidden = i !== step))
  tabs.forEach((tab, i) => (tab.ariaPressed = String(i === step)))
  const last = step === STEPS.length - 1
  back.hidden = step === 0
  $('#make-link').hidden = saveNote.hidden = step > 0
  forward.hidden = last
  submit.hidden = preview.hidden = previewBox.hidden = !last
  if (!move) return
  const title = STEPS[step].body.querySelector('h2')!
  title.tabIndex = -1
  title.focus({ preventScroll: true })
  form.scrollIntoView()
}

/** 다음 단계로 갈 때는 이 단계의 칸만 본다. 다른 칸은 맞는 값으로 채워 놓고 확인한다. */
const VALID = {
  name: '-', summary: '-', category: CATEGORIES[0], version: '1.0', screen: { text: '-', crop: { x: 0, y: 0, w: 1, h: 1 } }, checked: ['-'], unchecked: [], caution: '',
  controls: [[GESTURES[0], '-']], usage: ['-'], installs: [{ kind: 'hub', url: '', needs: ['-'], steps: ['-'] }], privacy: ['-'], changes: [], troubles: [], real: false,
}
function advance() {
  clearErrors()
  const filled = collect()
  const mine = Object.fromEntries(STEPS[step].keys.map((key) => [key, filled[key]]))
  try {
    cleanDraft({ ...VALID, source: `https://github.com/${login}/app`, ...mine }, login)
  } catch (error) {
    if (!(error instanceof DraftError)) throw error
    return showError(error.message, error.field)
  }
  go(step + 1)
}
back.onclick = () => go(step - 1)
forward.onclick = advance

const saveNote = el('p', { className: 'small' }, '적은 글은 이 브라우저에 저장됩니다. 그림은 저장되지 않습니다.')
const form = el(
  'form',
  { noValidate: true },
  saveNote,
  el('div', { className: 'modes steps-bar', role: 'group', ariaLabel: '단계' }, ...tabs),
  ...STEPS.map(({ body }) => body),
  el('div', { id: 'send' }, el('div', { className: 'actions' }, back, forward, submit, preview)),
  previewBox,
)
form.querySelector('fieldset')!.dataset.field = 'controls'
form.querySelector('.options')!.setAttribute('data-field', 'installs')
troubles.parentElement!.dataset.field = 'troubles'
rights.closest('div')!.dataset.field = 'rights'

form.oninput = (event) => event.target !== storeFiles && localStorage.setItem(key(), JSON.stringify(collect()))
form.onsubmit = async (event) => {
  event.preventDefault()
  // 앞 단계에서 Enter를 누르면 다음 단계로 간다.
  if (step < STEPS.length - 1) return advance()
  const draft = checkedDraft()
  if (!draft) return
  if (!rights.checked) return showError('공유해도 되는 앱인지 확인해 주세요', 'rights')
  if (busy.size) return showError('그림을 준비하고 있습니다. 잠시 뒤에 다시 눌러 주세요.')
  submit.disabled = true
  const answer = await send(id ? 'PUT' : 'POST', id ? `submissions/${id}` : 'submissions', { key: requestKey, data: draft, glasses: toBase64(glasses), phone: phone && toBase64(phone) })
  submit.disabled = false
  if (answer.ok) {
    // 뒤로 와서 다른 앱을 보내도 방금 보낸 앱을 덮어쓰지 않게 한다.
    requestKey = crypto.randomUUID()
    localStorage.removeItem(key())
    location.assign('mine?sent')
  } else if (answer.status === 401) showError('로그인이 풀렸습니다. 적은 글은 저장돼 있으니 로그인하고 그림만 다시 골라 주세요. ', undefined, loginLink('로그인', 'link'))
  else showError(answer.error ?? '보내지 못했습니다. 적은 내용은 그대로 있으니 잠시 뒤에 다시 눌러 주세요.', answer.field)
}

/** 고치는 앱의 글과 그림을 채운다. */
async function loadOwn() {
  const mine = await read<Mine>('mine')
  if (!mine) return '지금은 앱을 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'
  const waiting = mine.submissions.find((item) => item.id === id)
  const item = waiting ?? mine.apps.find((app) => app.id === id)
  if (!item) return '내가 올린 앱이 아니거나 이미 내린 앱입니다.'
  fill(item.data)
  // 지난 버전의 바뀐 점이 새 버전 것으로 보이지 않게 비운다.
  if (!waiting) changes.value = ''
  const image = async (kind: 'glasses' | 'phone') => {
    const response = await fetch(imageUrl(item, kind, Boolean(waiting)))
    if (!response.ok) throw new Error()
    return response.blob()
  }
  try {
    ;(await useGlasses(await image('glasses')))()
    if (item.phone) (await usePhone(await image('phone')))()
    drawGlasses()
    drawPhone()
  } catch {
    return '지금은 그림을 불러오지 못했습니다. 잠시 뒤에 새로 고쳐 주세요.'
  }
}

async function open() {
  if (id) {
    const problem = await loadOwn()
    if (problem) return $('#form').replaceChildren(el('p', { role: 'alert' }, problem))
    $('h1').textContent = '앱 고치기'
    document.title = '앱 고치기 · Even 앱 모음'
  } else {
    addTrouble()
    source.placeholder = `https://github.com/${login}/내-앱`
  }
  const saved = localStorage.getItem(key())
  $('#form').replaceChildren(form)
  go(0, false)
  if (!saved) return
  fill(JSON.parse(saved))
  drawGlasses()
  const reset = el('button', { type: 'button', className: 'plain' }, '저장된 글 지우기')
  reset.onclick = () => {
    localStorage.removeItem(key())
    location.reload()
  }
  form.prepend(el('p', { role: 'status' }, `지난번에 적던 글을 불러왔습니다.${id ? '' : ' 그림은 다시 골라 주세요.'} `, reset))
}

connect((state) => {
  // 쓰는 중에 로그인이 바뀌어도 적던 양식은 지우지 않는다.
  if (login) return
  if (state?.me?.github) {
    login = state.me.github
    open()
  } else if (state?.me) {
    // 받기·소스 링크가 올린 사람의 것인지 확인하는 데 GitHub 아이디를 쓴다.
    const link = state.login === 'github' ? [loginLink('GitHub 연결', 'button', '', '', '/api/login')] : []
    $('#form').replaceChildren(el('p', {}, '앱을 올리려면 GitHub를 한 번 연결해 주세요. 받기·소스 링크가 내 것인지 확인하는 데만 씁니다.'), ...link)
  } else {
    const text = state ? '앱을 올리려면 로그인해 주세요.' : '지금은 앱을 올릴 수 없습니다. 잠시 뒤에 다시 와 주세요.'
    $('#form').replaceChildren(el('p', {}, text), ...(state ? [loginLink('로그인하고 앱 올리기', 'button')] : []))
  }
})

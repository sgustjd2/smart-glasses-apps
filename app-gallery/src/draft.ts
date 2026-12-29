// 올린 앱의 내용. 양식과 서버가 같은 규칙으로 확인한다.
import { https, splitLinks } from './https.ts'
import { CATEGORIES, type App, type Category, type Install, type InstallKind } from './types.ts'

export type Crop = { x: number; y: number; w: number; h: number }
export type DraftInstall = { kind: InstallKind; needs: string[]; steps: string[]; url: string }
export type Draft = {
  name: string
  summary: string
  category: Category
  version: string
  source: string
  screen: { text: string; crop: Crop }
  /** 만든 사람이 실제 안경에서 확인했는지 */
  real: boolean
  checked: string[]
  unchecked: string[]
  caution: string
  controls: [string, string][]
  usage: string[]
  installs: DraftInstall[]
  troubles: [string, string][]
  privacy: string[]
  /** 이번 버전에서 바뀐 점. 예전에 올린 앱에는 없다 */
  changes?: string[]
}

export const GESTURES = ['누르기', '아래로 밀기', '위로 밀기', '두 번 누르기']
/** 양식에 보이는 순서 */
export const KINDS: InstallKind[] = ['hub', 'beta', 'kit', 'laptop', 'self', 'qr']
/** 주소가 꼭 있어야 하는 방법 */
export const needsUrl = (kind: InstallKind) => kind === 'kit' || kind === 'laptop' || kind === 'qr'

export const GLASSES_LIMIT = 200_000
export const PHONE_LIMIT = 300_000
export const PHONE_MAX = { width: 750, height: 2000 }

/** 어느 칸이 왜 틀렸는지 */
export class DraftError extends Error {
  field: string
  constructor(field: string, message: string) {
    super(message)
    this.field = field
  }
}

/** 올린 사람의 GitHub 주소인지. host와 첫 경로를 풀어서 비교한다. */
export function ownGithub(url: string, login: string) {
  const parsed = https(url) && new URL(url)
  if (!parsed || parsed.host !== 'github.com' || parsed.username || parsed.password) return false
  const [, owner, repo] = parsed.pathname.split('/')
  return owner.toLowerCase() === login.toLowerCase() && Boolean(repo)
}

function ownPages(url: string, login: string) {
  const parsed = https(url) && new URL(url)
  return Boolean(parsed && parsed.host === `${login.toLowerCase()}.github.io` && !parsed.username && !parsed.password)
}

const KNOWN_HOSTS = ['nodejs.org', 'tailscale.com', 'hub.evenrealities.com', 'ollama.com', 'www.python.org']
/** 올린 글 속에서 누를 수 있게 할 주소. 나머지는 글자로만 보인다. */
export const allowedLink = (url: string, login: string) => {
  const parsed = https(url) && new URL(url)
  return Boolean(parsed && ((KNOWN_HOSTS.includes(parsed.host) && !parsed.username && !parsed.password) || ownGithub(url, login)))
}

// 보이지 않는 글자와 글 방향을 뒤집는 글자는 뺀다.
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\u00ad\u061c\u115f\u1160\u2800\u3164\uffa0]/g

function text(field: string, value: unknown, max: number, required = true) {
  const result = typeof value === 'string' ? value.normalize('NFC').replace(HIDDEN, '').trim() : ''
  if (required && !/[\p{L}\p{N}\p{S}\p{P}]/u.test(result)) throw new DraftError(field, '꼭 적어야 하는 칸입니다')
  if (result.length > max) throw new DraftError(field, `${max}자까지 적을 수 있습니다`)
  return result
}
const line = (field: string, value: unknown, max: number, required = true) => text(field, value, max, required).replace(/\s*\n\s*/g, ' ')

function lines(field: string, value: unknown, count: number, required = true) {
  const result = (Array.isArray(value) ? value : []).map((item) => line(field, item, 300, false)).filter(Boolean)
  if (required && !result.length) throw new DraftError(field, '한 줄 이상 적어 주세요')
  if (result.length > count) throw new DraftError(field, `${count}줄까지 적을 수 있습니다`)
  return result
}

function pairs(field: string, value: unknown, count: number, max: number) {
  const list = (Array.isArray(value) ? value : []).filter(Array.isArray)
  if (list.length > count) throw new DraftError(field, `${count}개까지 적을 수 있습니다`)
  return list.map((item): [string, string] => [line(field, item[0], 100), line(field, item[1], max)])
}

function crop(value: unknown): Crop {
  const { x, y, w, h } = (value ?? {}) as Crop
  const fits = [x, y, w, h].every(Number.isInteger) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 576 && y + h <= 288
  if (!fits) throw new DraftError('glasses', '안경 화면 그림을 골라 주세요')
  return { x, y, w, h }
}

function install(value: unknown, login: string): DraftInstall {
  const raw = (value ?? {}) as DraftInstall
  if (!KINDS.includes(raw.kind)) throw new DraftError('installs', '설치 방법을 다시 골라 주세요')
  const field = `install-${raw.kind}`
  const url = needsUrl(raw.kind) ? line(field, raw.url, 300) : ''
  if (raw.kind === 'qr' && !ownPages(url, login)) throw new DraftError(field, `QR 주소는 https://${login.toLowerCase()}.github.io/ 로 시작해야 합니다`)
  if ((raw.kind === 'kit' || raw.kind === 'laptop') && !(ownGithub(url, login) && new URL(url).pathname.split('/')[3] === 'releases')) {
    throw new DraftError(field, `받는 주소는 https://github.com/${login}/저장소/releases/… 여야 합니다`)
  }
  return { kind: raw.kind, needs: lines(field, raw.needs, 10), steps: lines(field, raw.steps, 15), url }
}

const str = (value: unknown) => (typeof value === 'string' ? value : '')
const strs = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])
const twos = (value: unknown) => (Array.isArray(value) ? value.filter(Array.isArray).map((item): [string, string] => [str(item[0]), str(item[1])]) : [])

/**
 * store.json을 양식에 넣을 모양으로 바꾼다. 빠지거나 틀린 모양의 칸은 비워 두고, 확인은 cleanDraft가 한다.
 * "실제 안경에서 확인"은 사람이 직접 표시하는 것이라 파일에서 받지 않는다.
 */
export function fromFile(value: unknown, login: string): Draft {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const mine = (url: unknown) => str(url).replace(/your_id/gi, () => login.toLowerCase())
  const installs = (Array.isArray(raw.installs) ? raw.installs : []) as Record<string, unknown>[]
  return {
    name: str(raw.name),
    summary: str(raw.summary),
    category: (CATEGORIES.includes(raw.category as Category) ? raw.category : '') as Category,
    version: str(raw.version),
    source: mine(raw.source),
    screen: { text: str((raw.screen as { text?: unknown } | undefined)?.text), crop: { x: 0, y: 0, w: 576, h: 288 } },
    real: false,
    checked: strs(raw.checked),
    unchecked: strs(raw.unchecked),
    caution: str(raw.caution),
    controls: twos(raw.controls),
    usage: strs(raw.usage),
    installs: installs.filter((item) => KINDS.includes(item?.kind as InstallKind)).map((item) => ({ kind: item.kind as InstallKind, url: mine(item.url), needs: strs(item.needs), steps: strs(item.steps) })),
    troubles: twos(raw.troubles),
    privacy: strs(raw.privacy),
    changes: strs(raw.changes),
  }
}

/** AI가 남겨 둔 빈자리가 있는 칸. 없으면 undefined */
// '아직 확인하지 않은 것'에는 확인 필요라고 적는 것이 맞아 보지 않는다.
export function unfinished({ installs, screen, real: _, unchecked: __, ...rest }: Draft) {
  const left = (value: unknown) => /확인 필요|YOUR_(ID|REPO)/i.test(JSON.stringify(value))
  return Object.entries({ ...rest, screen: screen.text }).find(([, value]) => left(value))?.[0] ?? installs.filter(left).map((item) => `install-${item.kind}`)[0]
}

/** 정해진 항목만 남긴다. 틀린 곳이 있으면 DraftError를 던진다. */
export function cleanDraft(value: unknown, login: string): Draft {
  const raw = (value ?? {}) as Draft
  // 양식에 보이는 순서대로 확인해서 맨 위의 틀린 칸부터 알려 준다.
  const name = line('name', raw.name, 30)
  const summary = line('summary', raw.summary, 60)
  if (!CATEGORIES.includes(raw.category)) throw new DraftError('category', '분류를 골라 주세요')
  const version = line('version', raw.version, 20)
  if (!/^\d+(\.\d+){1,3}$/.test(version)) throw new DraftError('version', '0.1.0처럼 숫자와 점으로 적어 주세요')
  const source = line('source', raw.source, 300)
  if (!ownGithub(source, login)) throw new DraftError('source', `https://github.com/${login}/저장소 주소를 적어 주세요`)
  const screen = { crop: crop(raw.screen?.crop), text: text('screen', raw.screen?.text, 600) }
  const usage = lines('usage', raw.usage, 12)
  const controls = pairs('controls', raw.controls, GESTURES.length, 100)
  if (!controls.length || controls.some(([key]) => !GESTURES.includes(key))) throw new DraftError('controls', '안경 조작을 하나 이상 적어 주세요')
  const caution = line('caution', raw.caution, 200, false)
  const installs = (Array.isArray(raw.installs) ? raw.installs : []).slice(0, KINDS.length).map((item) => install(item, login))
  if (!installs.length) throw new DraftError('installs', '설치 방법을 하나 이상 골라 주세요')
  if (new Set(installs.map((item) => item.kind)).size !== installs.length) throw new DraftError('installs', '같은 설치 방법이 두 번 들어 있습니다')
  return {
    name,
    summary,
    category: raw.category,
    version,
    source,
    screen,
    real: raw.real === true,
    checked: lines('checked', raw.checked, 10),
    unchecked: lines('unchecked', raw.unchecked, 10, false),
    caution,
    controls,
    usage,
    installs,
    privacy: lines('privacy', raw.privacy, 6),
    changes: lines('changes', raw.changes, 6, false),
    troubles: pairs('troubles', raw.troubles, 10, 300),
  }
}

const NOTES: Record<InstallKind, string> = {
  hub: 'Even Hub에 올라간 앱입니다.',
  beta: '초대받은 분만 설치할 수 있는 비공개 베타입니다.',
  kit: '내 컴퓨터를 켜 둔 동안 쓸 수 있습니다.',
  laptop: '노트북에서 켜고, 폰과 같은 와이파이로 접속합니다.',
  self: '개발자가 직접 준비해서 설치하는 방법입니다.',
  qr: '설치하지 않고 바로 열어 보는 방법입니다. 폰을 잠그거나 다른 앱으로 가면 꺼질 수 있습니다.',
}

/** 올린 내용을 사이트가 보여 주는 모양으로 바꾼다. */
export function toApp(id: string, author: string, draft: Draft, phone: boolean): App {
  const { real, caution, installs, checked, unchecked, changes, screen: _, ...rest } = draft
  return {
    ...rest,
    id,
    author,
    caution: caution || undefined,
    changes: changes?.length ? changes : undefined,
    status: real ? '만든 사람이 실제 안경에서 확인' : '실제 안경 미확인',
    checked: real ? ['실제 안경 (만든 사람이 확인)', ...checked] : checked,
    unchecked: real ? unchecked : ['실제 안경', ...unchecked.filter((item) => item !== '실제 안경')],
    phone: phone ? '폰 화면' : '',
    installs: installs.map(({ kind, needs, steps, url }): Install => ({
      kind,
      note: NOTES[kind],
      needs,
      steps,
      ...(kind === 'qr' ? { qr: url } : url && { link: { label: '받는 곳', url } }),
    })),
  }
}

const links = (texts: string[]) => texts.flatMap((text) => splitLinks(text).filter((_, i) => i % 2))
/** 관리자가 볼 수 있게 내용에 든 주소를 모두 모은다. */
export const allUrls = ({ source, installs, usage, privacy, caution, troubles, changes = [] }: Draft) => [
  ...new Set([source, ...installs.map((item) => item.url).filter(Boolean), ...links([caution, ...changes, ...usage, ...privacy, ...troubles.flat(), ...installs.flatMap((item) => [...item.needs, ...item.steps])])]),
]

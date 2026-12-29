import qrcode from 'qrcode-generator'
import { send } from './account.ts'
import type { Entry } from './catalog.ts'
import { el, lens, setParams } from './dom.ts'
import { allowedLink } from './draft.ts'
import { https, splitLinks } from './https.ts'
import { appIcon } from './icons.ts'
import { defaultInstall, INSTALLS } from './installs.ts'
import { day, isDownload } from './state.ts'
import type { Install } from './types.ts'
import { view } from './view.ts'

const SVG = 'http://www.w3.org/2000/svg'
/** 글에 적힌 https 주소를 누를 수 있게 한다. 다른 사람이 올린 글에서는 정해 둔 곳만 된다. */
const withLinks = (text: string, maker?: string) =>
  splitLinks(text).map((part, i) => (i % 2 && (maker === undefined || allowedLink(part, maker)) ? el('a', { href: part }, part.replace('https://', '')) : part))
const list = (tag: 'ul' | 'ol', items: string[], maker?: string) => el(tag, {}, ...items.map((item) => el('li', {}, ...withLinks(item, maker))))
export const section = (title: string, ...children: Parameters<typeof el>[2][]) => el('section', {}, el('h2', {}, title), ...children)

/** 상세 화면의 탭에 속하는 구역 */
const tabbed = <T extends HTMLElement>(tab: 'usage' | 'install' | 'ratings', node: T) => (node.setAttribute('data-tab', tab), node)

function outLink(label: string, url: string) {
  const href = https(url)
  return href && el('a', { href, className: 'link' }, label)
}

/** 왼쪽에 이름, 오른쪽에 값을 둔 표 */
const table = (rows: [string, ...(string | Node)[]][]) =>
  el('table', {}, el('tbody', {}, ...rows.map(([name, ...values]) => el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, ...values)))))

function checks(app: Entry) {
  const lines = (items: string[]) => items.map((item) => el('div', {}, item))
  const rows: [string, ...Node[]][] = [['확인함', ...lines(app.checked)]]
  if (app.unchecked.length) rows.push(['아직', ...lines(app.unchecked)])
  const box = section(app.maker ? '만든 사람이 확인한 것' : '어디까지 확인했나요', table(rows))
  box.className = 'checks'
  return box
}

function controls(app: Entry) {
  return tabbed('usage', section('안경 조작', table(app.controls.map(([key, action]) => [key, action]))))
}

/** 흰 바탕에 둘레 4칸을 둔 QR */
function qrImage(url: string) {
  const code = qrcode(0, 'M')
  code.addData(url)
  code.make()
  const count = code.getModuleCount()
  let path = ''
  for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${count + 8} ${count + 8}`)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', 'Even 앱의 Scan QR로 찍을 QR')
  const dark = document.createElementNS(SVG, 'path')
  dark.setAttribute('d', path)
  svg.append(dark)
  return svg
}

let counted = false

function installDetail(app: Entry, install: Install, invite?: HTMLElement) {
  const qr = https(install.qr)
  const link = install.link && outLink(install.link.label, install.link.url)
  if (link && isDownload(install.kind)) {
    link.onclick = () => {
      // 첫 요청의 쿠키가 오기 전에 또 누르면 두 사람으로 세므로 한 페이지에서 한 번만 보낸다.
      if (counted) return
      counted = true
      send('POST', `downloads/${app.id}`).then(({ ok }) => (counted = ok))
    }
  }
  const unseen = app.unchecked.includes('실제 안경')
  return [
    el('p', {}, install.note),
    el('h3', {}, '준비물'),
    list('ul', install.needs, app.maker),
    link,
    app.maker && (link || qr) && el('p', { className: 'small' }, '만든 사람이 직접 올린 것입니다. 이 사이트가 검사한 파일이 아니고, 승인 뒤에 바뀔 수 있습니다.'),
    el('h3', {}, '순서'),
    unseen && el('p', { className: 'small' }, '실제 안경에서는 다르게 보일 수 있습니다.'),
    list('ol', install.steps, app.maker),
    install.kind === 'beta' && invite,
    qr &&
      el(
        'figure',
        { className: 'qr' },
        qrImage(qr),
        el('figcaption', {}, unseen && '실제 안경 미확인', el('span', { className: 'on-phone' }, '이 페이지를 컴퓨터나 다른 폰에 띄우고 Even 앱으로 찍으세요.')),
      ),
  ].filter((node) => node instanceof Node)
}

function installs(app: Entry, full: boolean, invite?: HTMLElement) {
  const asked = new URLSearchParams(location.search).get('install')
  const chosen = app.installs.find((install) => install.kind === asked) ?? defaultInstall(app)
  const box = section('설치 방법')
  box.id = 'install'
  tabbed('install', box)
  if (full || app.installs.length === 1) {
    for (const install of app.installs) {
      const { name, condition } = INSTALLS[install.kind]
      box.append(el('div', {}, el('h3', {}, name), el('p', { className: 'small' }, condition), ...installDetail(app, install, invite)))
    }
    return box
  }
  const detail = el('div', {}, ...installDetail(app, chosen, invite))
  const options = app.installs.map((install) => {
    const { name, condition } = INSTALLS[install.kind]
    const radio = el('input', { type: 'radio', name: 'install', value: install.kind, checked: install === chosen, autocomplete: 'off' })
    radio.onchange = () => {
      detail.replaceChildren(...installDetail(app, install, invite))
      setParams({ install: install.kind })
    }
    return el('label', {}, radio, el('span', {}, el('b', {}, name), el('span', { className: 'small' }, condition)))
  })
  box.append(el('div', { className: 'choose' }, el('fieldset', {}, el('legend', {}, '어떻게 설치할까요?'), ...options), detail))
  return box
}

/** 앱 하나의 설명. full이면 접힌 곳 없이 모두 펼친다. invite는 초대받는 방법 아래에 붙는다. */
export function detail(app: Entry, full = false, invite?: HTMLElement) {
  const fold = (title: string, text: string) => el('details', { open: full }, el('summary', {}, title), el('p', {}, text))
  const phone = app.phoneImage && el('figure', { className: 'phone' }, el('img', { src: app.phoneImage, alt: '' }), el('figcaption', { className: 'small' }, app.phone))
  const read = fold('화면에 나온 글 크게 보기', app.screen.text)
  read.className = 'read'
  const crop = () => el('figure', { className: 'screen' }, lens(app), el('figcaption', { className: 'small' }, '글자가 있는 부분만 잘라 보여 줍니다.'))
  // 올리기와 검토 화면(full)에서는 올린 그림만 보여 준다.
  return el(
    'div',
    { className: 'detail' },
    el(
      'header',
      {},
      appIcon(app),
      el('h1', {}, app.name),
      el('p', {}, app.summary),
      el('p', { className: 'small' }, `${INSTALLS[defaultInstall(app).kind].short} · ${app.status}`),
      el('dl', { className: 'facts' }, ...[['분류', app.category], ['버전', app.version], ...(app.updated ? [['업데이트', day(app.updated)]] : [])].map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value)))),
      el('div', { className: 'actions' }, el('a', { href: '#install', className: 'button' }, '설치 방법 보기'), el('span', { id: 'favorite' }), el('span', { id: 'share' })),
      el('p', { id: 'saved', className: 'small', role: 'status' }),
    ),
    full ? crop() : view(app),
    full && read,
    el(
      'div',
      { className: 'about' },
      el(
        'div',
        {},
        checks(app),
        app.caution && section('주의', el('p', {}, app.caution)),
        controls(app),
        tabbed('usage', Object.assign(section('쓰는 방법', list('ol', app.usage, app.maker)), { id: 'usage' })),
      ),
      phone ? tabbed('usage', phone) : undefined,
    ),
    installs(app, full, invite),
    app.changes && tabbed('usage', section(`버전 ${app.version}에서 바뀐 점`, list('ul', app.changes, app.maker))),
    app.troubles.length > 0 && tabbed('install', Object.assign(section('막힐 때', ...app.troubles.map(([problem, fix]) => fold(problem, fix))), { id: 'troubles' })),
    Object.assign(section('개인정보', list('ul', app.privacy, app.maker)), { className: 'privacy' }),
    Object.assign(section(
      '앱 정보',
      table([['만든 사람', app.author]]),
      outLink('소스 보기', app.source),
    ), { className: 'info' }),
  )
}

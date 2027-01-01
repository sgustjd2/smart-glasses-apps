// 이 컴퓨터의 브라우저에 보이는 안내 화면
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'
import { type App, GROUPS, keyOf, type Need } from './apps.ts'
import { type Net, stateOf } from './tailscale.ts'

/** broken 앱을 켜지 못한 까닭 */
export type Row = { app: App; broken: string; keyed: boolean }

export const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
function qr(text: string): string {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  return code.createSvgTag({ cellSize: 5, margin: 20, scalable: true })
}

// 외부에서 받는 것이 없게 한 화면에 함께 싣는다. 나눠 줄 폴더에는 build.ts가 같은 파일을 옮긴다.
export const STYLES = ['tokens.css', 'components.css', 'theme.css', 'page.css']
const STYLE = STYLES.map((name) => readFileSync(join(import.meta.dirname, name), 'utf8')).join('')

const button = (path: string, id: string, label: string) => `<form method="post" action="${path}"><input type="hidden" name="id" value="${id}"><button class="btn${path === '/disconnect' ? ' btn-text' : ''}">${label}</button></form>`

function card({ app, broken, keyed }: Row, net: Net, needs: Partial<Record<Need, string>>): string {
  const state = stateOf(net, app.https, app.port)
  const lacks = app.needs.map((n) => needs[n]).filter((x): x is string => !!x)
  const url = `https://${net.host}:${app.https}`
  const needKey = !keyed && keyOf(app)
  const notes = [
    broken && `<p class="sub danger">${escape(broken)}</p>`,
    ...lacks.map((x) => `<p class="sub warning">${escape(x)}</p>`),
    needKey && `<form class="input-row" method="post" action="/key"><input type="hidden" name="id" value="${app.id}"><input type="password" class="input" name="key" aria-label="${needKey}" placeholder="${needKey}" autocomplete="off" required><button class="btn">켜기</button></form><p class="note">각자 받은 무료 키를 넣습니다. 저장하지 않으므로 켤 때마다 넣어야 합니다. 잘못 넣었으면 검은 창을 닫고 다시 켜세요.</p>`,
    state === 'other' && `<p class="sub warning">주소 ${app.https}번을 이미 다른 프로그램이 쓰고 있습니다.</p>`,
    state === 'public' && `<p class="sub danger">이 주소는 인터넷에 공개되어 있습니다. 개인 정보가 보일 수 있으니 Tailscale의 funnel을 끄세요.</p>`,
  ].filter(Boolean).join('')
  const ready = !broken && !needKey && !net.problem
  const action = ready && state === 'free' ? button('/connect', app.id, '폰에서 쓰기') : ready && state === 'ours' ? button('/disconnect', app.id, '그만 쓰기') : ''
  const open = ready && state === 'ours' ? `<div class="open">${qr(url)}<div><p>Even 앱에서 이 QR을 찍으세요.</p>${app.needs.includes('sms') ? `<p class="note">문자를 자동으로 받으려면 앱의 폰 화면에 나오는 순서대로 단축어를 만드세요. 보낼 주소:</p><code>${escape(url)}/api/message</code>` : ''}</div></div>` : ''
  return `<li class="item stack" id="${app.id}"${state === 'ours' ? ' aria-current="true"' : ''}><div class="row"><div class="item-main"><h3>${app.name}</h3><p class="sub">${app.what}</p></div>${action}</div>${notes}${open}</li>`
}

const SETUP = `<ol class="steps"><li>이 컴퓨터와 폰에 <a href="https://tailscale.com/download">Tailscale</a>을 설치하고 같은 계정으로 로그인합니다.</li><li>폰으로 <a href="https://hub.evenrealities.com/login">hub.evenrealities.com/login</a>에 Even 앱과 같은 계정으로 로그인합니다.</li><li>Even 앱을 완전히 종료했다가 다시 엽니다.</li><li>아래에서 쓸 앱의 <strong>폰에서 쓰기</strong>를 누르고, Even Hub 탭 오른쪽 위의 <strong>Scan QR</strong>로 찍습니다.</li></ol>
<p class="note">설치한 것이 있으면 이 화면을 새로 고치세요. 앱을 쓰는 동안 검은 창을 닫지 말고, 컴퓨터가 잠들지 않게 하세요.</p>`

export function page(rows: Row[], net: Net, needs: Partial<Record<Need, string>>, message = ''): string {
  // 주소를 만든 앱은 맨 위에 모아, 긴 목록에서 QR을 다시 찾지 않게 한다.
  const using = rows.filter((r) => !r.broken && !net.problem && stateOf(net, r.app.https, r.app.port) === 'ours')
  const rest = rows.filter((r) => !using.includes(r))
  const groups = GROUPS.filter((g) => rest.some((r) => r.app.group === g))
  const count = (g: string) => rest.filter((r) => r.app.group === g).length
  const list = (items: Row[]) => `<ul class="panel list">${items.map((r) => card(r, net, needs)).join('')}</ul>`
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>내 안경 앱</title><style>${STYLE}</style>
<body><main class="screen home"><header class="topbar"><h1>내 안경 앱</h1></header>
<p class="sub">앱은 모두 이 컴퓨터에서 돌고, 내 Tailscale에 로그인한 기기에서만 열립니다. 만든 사람의 컴퓨터에는 연결하지 않습니다.</p>
${message ? `<p class="panel warning" role="alert">${escape(message)}</p>` : ''}
${net.problem ? `<h2 class="section-title">처음 한 번</h2><section class="panel"><p class="warning">${escape(net.problem)}</p>${SETUP}</section>` : `<p class="note">이 컴퓨터는 준비됐습니다.</p><details class="fold"><summary>처음 설정 방법</summary>${SETUP}</details>`}
<details class="fold"><summary>R1 반지 쓰기</summary><p class="note">모든 앱에서 누르기, 위아래 밀기, 두 번 누르기를 안경 다리 대신 반지로 할 수 있습니다. 조작이 잘 안 되면 반지를 검지에 끼워 터치패드가 엄지 쪽을 향하게 하고, Even 앱의 내 기기에서 착용 손을 맞추세요. 실제 반지로는 확인하지 않았습니다.</p></details>
${using.length ? `<h2 class="section-title">지금 쓰는 앱</h2>${list(using)}` : ''}
<nav class="chips" aria-label="분류">${groups.map((g) => `<a class="btn chip" href="#${g}">${g} ${count(g)}</a>`).join('')}</nav>
${groups.map((g) => `<h2 class="section-title" id="${g}">${g}</h2>${list(rest.filter((r) => r.app.group === g))}`).join('')}</main></html>`
}

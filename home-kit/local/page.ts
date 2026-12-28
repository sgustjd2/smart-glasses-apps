// 이 컴퓨터의 브라우저에 보이는 안내 화면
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

const STYLE = `:root{color-scheme:light dark;--line:light-dark(#c9c9c9,#555);--muted:light-dark(#555,#b0b0b0);--warn:light-dark(#a32a1c,#ff9a90)}
*{box-sizing:border-box}body{margin:0 auto;max-width:760px;padding:32px 20px 64px;font:16px/1.6 -apple-system,'Segoe UI','Malgun Gothic',system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
h1{font-size:26px;margin:0 0 8px}h2{font-size:19px;margin:48px 0 8px}h3{font-size:17px;margin:0 0 2px}p{margin:0}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:24px}nav a{display:flex;align-items:center;min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:6px;color:inherit;text-decoration:none}
summary{min-height:44px;line-height:44px;cursor:pointer}ol{padding-left:22px}.muted{color:var(--muted)}.warn{color:var(--warn)}
article{padding:20px 0;border-top:1px solid var(--line)}.row{display:flex;gap:16px;justify-content:space-between;align-items:center}
button,input{min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit;font:inherit}button{white-space:nowrap;cursor:pointer}
form.key{display:flex;gap:8px;margin-top:8px}form.key input{flex:1;min-width:0}form.key+p{margin-top:8px}:focus-visible{outline:2px solid;outline-offset:2px}
.open{display:flex;gap:20px;align-items:center;margin-top:12px;flex-wrap:wrap}.open svg{width:200px;height:200px;border-radius:6px;background:#fff}code{user-select:all}`

const button = (path: string, id: string, label: string) => `<form method="post" action="${path}"><input type="hidden" name="id" value="${id}"><button>${label}</button></form>`

function card({ app, broken, keyed }: Row, net: Net, needs: Partial<Record<Need, string>>): string {
  const state = stateOf(net, app.https, app.port)
  const lacks = app.needs.map((n) => needs[n]).filter((x): x is string => !!x)
  const url = `https://${net.host}:${app.https}`
  const needKey = !keyed && keyOf(app)
  const notes = [
    broken && `<p class="warn">${escape(broken)}</p>`,
    ...lacks.map((x) => `<p class="warn">${escape(x)}</p>`),
    needKey && `<form class="key" method="post" action="/key"><input type="hidden" name="id" value="${app.id}"><input type="password" name="key" aria-label="${needKey}" placeholder="${needKey}" autocomplete="off" required><button>켜기</button></form><p class="muted">각자 받은 무료 키를 넣습니다. 저장하지 않으므로 켤 때마다 넣어야 합니다. 잘못 넣었으면 검은 창을 닫고 다시 켜세요.</p>`,
    state === 'other' && `<p class="warn">주소 ${app.https}번을 이미 다른 프로그램이 쓰고 있습니다.</p>`,
    state === 'public' && `<p class="warn">이 주소는 인터넷에 공개되어 있습니다. 개인 정보가 보일 수 있으니 Tailscale의 funnel을 끄세요.</p>`,
  ].filter(Boolean).join('')
  const ready = !broken && !needKey && !net.problem
  const action = ready && state === 'free' ? button('/connect', app.id, '폰에서 쓰기') : ready && state === 'ours' ? button('/disconnect', app.id, '그만 쓰기') : ''
  const open = ready && state === 'ours' ? `<div class="open">${qr(url)}<div><p>Even 앱에서 이 QR을 찍으세요.</p>${app.needs.includes('sms') ? `<p class="muted">문자를 자동으로 받으려면 앱의 폰 화면에 나오는 순서대로 단축어를 만드세요. 보낼 주소:</p><code>${escape(url)}/api/message</code>` : ''}</div></div>` : ''
  return `<article><div class="row"><div><h3>${app.name}</h3><p class="muted">${app.what}</p></div>${action}</div>${notes}${open}</article>`
}

const SETUP = `<ol><li>이 컴퓨터와 폰에 <a href="https://tailscale.com/download">Tailscale</a>을 설치하고 같은 계정으로 로그인합니다.</li><li>폰의 Even 앱에서 개발자 모드를 켭니다.</li><li>아래에서 쓸 앱의 <strong>폰에서 쓰기</strong>를 누르고 QR을 찍습니다.</li></ol>
<p class="muted">설치한 것이 있으면 이 화면을 새로 고치세요. 앱을 쓰는 동안 검은 창을 닫지 말고, 컴퓨터가 잠들지 않게 하세요.</p>`

export function page(rows: Row[], net: Net, needs: Partial<Record<Need, string>>, message = ''): string {
  const groups = GROUPS.filter((g) => rows.some((r) => r.app.group === g))
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>내 안경 앱</title><style>${STYLE}</style>
<h1>내 안경 앱</h1><p>앱은 모두 이 컴퓨터에서 돌고, 내 Tailscale에 로그인한 기기에서만 열립니다. 만든 사람의 컴퓨터에는 연결하지 않습니다.</p>
${message ? `<p class="warn" role="alert">${escape(message)}</p>` : ''}
${net.problem ? `<h2>처음 한 번</h2><p class="warn">${escape(net.problem)}</p>${SETUP}` : `<p class="muted">이 컴퓨터는 준비됐습니다.</p><details><summary>처음 설정 방법</summary>${SETUP}</details>`}
<nav aria-label="분류">${groups.map((g) => `<a href="#${g}">${g} ${rows.filter((r) => r.app.group === g).length}</a>`).join('')}</nav>
${groups.map((g) => `<h2 id="${g}">${g}</h2>${rows.filter((r) => r.app.group === g).map((r) => card(r, net, needs)).join('')}`).join('')}</html>`
}

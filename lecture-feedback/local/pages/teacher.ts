// 강사 전용 화면. 안경 앱의 비밀 주소가 나오므로 노트북에서만 열린다.
import { qrSvg } from '../../shared/qr.ts'
import type { AddressKind } from '../address.ts'
import type { TeacherState } from '../admin.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

const KIND: Record<AddressKind, string> = {
  lan: '', virtual: '가상 장치', vpn: 'VPN 또는 통신사 주소', public: '인터넷에 바로 열리는 주소라 쓸 수 없음',
}
let shownApp = ''
let shownCheck = ''
let shownChoices = ''
let hadHost = false
/** 잠자기 방지는 켜지는 데 몇 초 걸린다. 그동안은 경고하지 않는다 */
const opened = Date.now()

function reveal(open: boolean) {
  $('app-qr').hidden = !open
  $('toggle').setAttribute('aria-expanded', String(open))
  setText('toggle', open ? '안경 앱 QR 숨기기' : '안경 앱 QR 보이기')
}
$('toggle').addEventListener('click', () => reveal($('app-qr').hidden))

function drawChoices(s: TeacherState) {
  const key = JSON.stringify([s.addresses, s.ip])
  if (key === shownChoices) return
  shownChoices = key
  const usable = s.addresses.filter((a) => a.kind !== 'public')
  // 고를 것이 있을 때만 보인다.
  $('choices').hidden = usable.length === 0 || (usable.length === 1 && usable[0].ip === s.ip)
  $('choices').replaceChildren(...s.addresses.map((a) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pick'
    const line = (text: string, name = '') => Object.assign(document.createElement('div'), { textContent: text, className: name })
    button.append(line(a.name || a.ip), line([a.name && a.ip, KIND[a.kind], a.ip === s.ip && '사용 중'].filter(Boolean).join(' · '), 'sub num'))
    button.disabled = a.kind === 'public'
    button.setAttribute('aria-pressed', String(a.ip === s.ip))
    button.addEventListener('click', async () => {
      await fetch(`/api/address/${a.ip}`, { method: 'POST' }).catch(() => {})
      void update()
    })
    const item = Object.assign(document.createElement('li'), { className: 'item' })
    if (a.ip === s.ip) item.setAttribute('aria-current', 'true')
    item.append(button)
    return item
  }))
}

async function update() {
  const s: TeacherState | null = await fetch('/api/teacher').then((r) => r.json()).catch(() => null)
  $('offline').hidden = s !== null
  if (!s) return reveal(false)

  setText('address', s.appUrl ? `지금 쓰는 주소는 ${new URL(s.appUrl).host}입니다.${s.addresses.length > 1 ? ' 폰과 같은 와이파이가 아니면 아래에서 바꾸세요.' : ''}`
    : s.addresses.some((a) => a.kind !== 'public') ? '저절로 고를 주소가 없습니다. 아래에서 고르거나 와이파이에 연결하세요.'
    : '와이파이에 연결되어 있지 않습니다. 연결하면 저절로 이어집니다.')
  drawChoices(s)

  $('notice').hidden = !s.moved
  if (s.moved) {
    setText('notice', '노트북의 와이파이 주소가 바뀌었습니다. 강의실 화면을 가린 뒤 안경 앱 QR을 다시 찍고 강의방 열기를 누르세요. 질문은 그대로 있습니다. '
      + '학생들도 강의실 화면의 새 QR을 찍어야 합니다. 그다음 폰에서 ‘반응 새로 받기’를 누르세요. 모두 다시 들어왔으면 이 안내는 무시해도 됩니다.')
  }

  $('sleep').hidden = s.awake || Date.now() - opened < 10_000
  setText('sleep', '잠자기 방지를 켜지 못했습니다. 강의 중에 노트북이 잠들면 모두 끊깁니다. ' + (s.windows
    ? '설정 → 시스템 → 전원에서 화면과 절전 시간을 강의보다 길게 바꾸세요.'
    : '시스템 설정의 배터리와 잠금 화면에서 잠자기 시간을 강의보다 길게 바꾸세요.'))

  $('check').hidden = $('glasses').hidden = !s.appUrl
  if (!s.appUrl) {
    reveal(false)
    return
  }
  const check = `${new URL(s.appUrl).origin}/check`
  if (check !== shownCheck) {
    shownCheck = check
    $('check-qr').replaceChildren(qrSvg(check, '접속 확인 QR'))
  }
  const at = s.phoneAt && new Date(s.phoneAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
  setText('phone', at ? `폰 접속 확인됨 (${at})` : '아직 접속한 폰이 없습니다. 열리지 않으면 아래 ‘접속이 안 될 때’를 보세요.')
  $('phone').classList.toggle('good', !!at)

  if (s.appUrl !== shownApp) {
    shownApp = s.appUrl
    $('app-qr').replaceChildren(qrSvg(s.appUrl, '안경 앱 QR'))
  }
  // 안경 앱이 이어지면 QR을 저절로 숨긴다.
  if (s.hosts > 0 && !hadHost) reveal(false)
  hadHost = s.hosts > 0
  setText('host', s.hosts > 0 ? `안경 앱 연결됨. 강의방 ${s.code}, 접속한 학생 폰 ${s.students}대`
    : s.code ? `강의방 ${s.code}은 열려 있지만 안경 앱이 끊겼습니다. 접속한 학생 폰 ${s.students}대`
    : '아직 강의방을 열지 않았습니다.')
  $('host').classList.toggle('good', s.hosts > 0)
  setText('firewall', s.windows
    ? '처음 켤 때 뜬 윈도우 방화벽 창에서 허용을 눌렀는지 봅니다. 이 와이파이가 ‘공용’이면 공용 네트워크도 허용해야 합니다. 취소했다면 Windows 보안 → 방화벽 및 네트워크 보호 → 방화벽에서 앱 허용에서 Node.js를 허용합니다. 관리자 권한이 필요합니다.'
    : s.firewallOn
    ? '이 맥은 방화벽이 켜져 있습니다. ‘node가 들어오는 연결을 허용하겠습니까?’ 창이 뜨면 허용을 누르세요. 창이 없으면 시스템 설정 → 네트워크 → 방화벽 → 옵션에서 node를 허용합니다.'
    : '노트북의 방화벽이나 백신이 막고 있는지 봅니다. ‘node’의 접속을 허용할지 묻는 창이 뜨면 허용합니다.')
}
void update()
setInterval(update, 1500)

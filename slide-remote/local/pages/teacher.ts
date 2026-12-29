// 강사 전용 화면. 안경 앱의 비밀 주소가 나오므로 노트북에서만 열린다.
import { qrSvg } from '../../shared/qr.ts'
import type { AddressKind } from '../address.ts'
import type { TeacherState } from '../admin.ts'
import type { PowerPointStatus } from '../powerpoint.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

const KIND: Record<AddressKind, string> = {
  lan: '', virtual: '가상 장치', vpn: 'VPN 또는 통신사 주소', public: '인터넷에 바로 열리는 주소라 쓸 수 없음',
}
const POWERPOINT: Record<PowerPointStatus, string> = {
  unsupported: '이 노트북은 윈도우가 아니라 파워포인트를 직접 넘길 수 없습니다. PDF로 저장해 쓰세요.',
  waiting: '파워포인트 슬라이드 쇼를 기다리는 중입니다.',
  showing: '파워포인트와 이어졌습니다.',
  custom: '일부 슬라이드만 보여 주는 쇼는 넘길 수 없습니다. 슬라이드 쇼 설정에서 ‘모두’를 고르세요.',
  failed: '파워포인트와 이야기하는 프로그램이 멈춰 다시 켜는 중입니다. 계속되면 PDF로 저장해 쓰세요.',
}
let shownApp = ''
let shownCheck = ''
let shownChoices = ''
let hadGlasses = false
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

  setText('source', s.source ? `${s.source === 'ppt' ? '파워포인트 슬라이드 쇼' : 'PDF'} ${s.slide}` : '열린 발표가 없습니다.')
  $('source').classList.toggle('good', s.source !== null)
  setText('powerpoint', POWERPOINT[s.powerpoint])
  setText('time', s.minutes === null ? '시간을 정하지 않았습니다.'
    : s.leftMs === null ? `${s.minutes}분으로 정했습니다. 아직 재지 않습니다.`
    : s.leftMs > 0 ? `${s.minutes}분 중 ${Math.ceil(s.leftMs / 60_000)}분 남음` : `${s.minutes}분이 지났습니다.`)
  $<HTMLButtonElement>('timer').disabled = s.minutes === null

  const moved = shownApp !== '' && s.appUrl !== null && s.appUrl !== shownApp
  if (moved) $('notice').hidden = false
  if (moved) {
    setText('notice', '노트북의 와이파이 주소가 바뀌었습니다. 학생에게 보이는 화면을 가린 뒤 안경 앱 QR을 다시 찍으세요.')
  }

  $('sleep').hidden = s.awake || Date.now() - opened < 10_000
  setText('sleep', '잠자기 방지를 켜지 못했습니다. 강의 중에 노트북이 잠들면 안경과 끊깁니다. ' + (s.windows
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
  if (s.glasses > 0 && !hadGlasses) reveal(false)
  if (s.glasses > 0) $('notice').hidden = true
  hadGlasses = s.glasses > 0
  setText('host', s.glasses > 0 ? '안경 앱 연결됨' : '아직 안경 앱이 연결되지 않았습니다.')
  $('host').classList.toggle('good', s.glasses > 0)
  setText('firewall', s.windows
    ? '처음 켤 때 뜬 윈도우 방화벽 창에서 허용을 눌렀는지 봅니다. 이 와이파이가 ‘공용’이면 공용 네트워크도 허용해야 합니다. 취소했다면 Windows 보안 → 방화벽 및 네트워크 보호 → 방화벽에서 앱 허용에서 Node.js를 허용합니다. 관리자 권한이 필요합니다.'
    : s.firewallOn
    ? '이 맥은 방화벽이 켜져 있습니다. ‘node가 들어오는 연결을 허용하겠습니까?’ 창이 뜨면 허용을 누르세요. 창이 없으면 시스템 설정 → 네트워크 → 방화벽 → 옵션에서 node를 허용합니다.'
    : '노트북의 방화벽이나 백신이 막고 있는지 봅니다. ‘node’의 접속을 허용할지 묻는 창이 뜨면 허용합니다.')
}

const post = (path: string) => fetch(path, { method: 'POST' }).catch(() => {}).then(update)
$('minutes-form').addEventListener('submit', (event) => {
  event.preventDefault()
  void post(`/api/minutes/${Number($<HTMLInputElement>('minutes').value) || 0}`)
})
$('timer').addEventListener('click', () => void post('/api/timer'))
void update()
setInterval(update, 1500)

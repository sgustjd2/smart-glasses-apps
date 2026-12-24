// 강의실 화면. 수강생 주소와 코드만 받는다. 강사용 주소는 이 화면에 오지 않는다.
import { qrSvg } from '../../shared/qr.ts'
import type { ClassState } from '../admin.ts'

const $ = (id: string) => document.getElementById(id)!
let shown = ''
let opened = false

async function update() {
  const state: ClassState | null = await fetch('/api/class').then((r) => r.json()).catch(() => null)
  $('offline').hidden = state !== null
  // 서버가 꺼졌으면 QR도 내린다. 찍어도 열리지 않는다.
  const url = state?.studentUrl ?? ''
  $('wait').hidden = url !== ''
  $('show').hidden = url === ''
  if (url) opened = true
  else if (opened) {
    $('wait-title').textContent = state?.code ? '와이파이 연결을 기다리고 있습니다' : '강의방이 닫혔습니다'
    $('wait-text').textContent = state?.code ? '연결되면 QR이 다시 나옵니다.' : '참여해 주셔서 고맙습니다.'
  }
  if (!url || url === shown) return
  shown = url
  $('qr').replaceChildren(qrSvg(url, `강의방 ${state!.code}에 들어가는 QR`))
  $('address').textContent = new URL(url).host
  $('big-code').textContent = state!.code
}
void update()
setInterval(update, 1500)

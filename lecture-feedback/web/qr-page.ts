// 강의실 PC에 크게 띄우는 QR. 서버에 접속하지 않는다.
import { parseCode } from '../shared/protocol.ts'
import { qrSvg } from '../shared/qr.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const input = $<HTMLInputElement>('code')

function show() {
  const code = parseCode(location.hash.slice(1))
  $('enter').hidden = !!code
  $('show').hidden = !code
  if (!code) return
  $('qr').replaceChildren(qrSvg(`${location.origin}/#${code}`, `강의방 ${code}에 들어가는 QR`))
  $('address').textContent = location.host
  $('big-code').textContent = code
}

$('code-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const code = parseCode(input.value)
  $('code-error').textContent = code ? '' : '코드를 다시 확인해 주세요.'
  if (code) location.hash = code
})
addEventListener('hashchange', show)
show()

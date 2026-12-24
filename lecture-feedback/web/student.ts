// 수강생 화면. 자기 반응과 질문만 다룬다. 다른 사람의 것은 서버가 보내지 않는다.
import { createLink } from '../shared/link.ts'
import {
  type AskError, CLOSE, isToken, makeToken, parseCode, protocolsWith, QUESTION_MAX, type Reaction,
  type StudentCommand, type StudentMessage,
} from '../shared/protocol.ts'
import { cleanText } from '../shared/room.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const buttons: Record<Reaction, HTMLButtonElement> = { ok: $('ok'), hard: $('hard') }
const NAMES: Record<Reaction, string> = { ok: '이해했어요', hard: '어려워요' }
const question = $<HTMLTextAreaElement>('question')
const sendButton = $<HTMLButtonElement>('send')

function showMessage(title: string, text = '', withForm = false) {
  $('message').hidden = false
  $('live').hidden = true
  $('offline').hidden = true
  $('message-title').textContent = title
  $('message-text').textContent = text
  $('code-form').hidden = !withForm
}

$('code-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const code = parseCode($<HTMLInputElement>('code').value)
  $('code-error').textContent = code ? '' : '코드를 다시 확인해 주세요.'
  if (!code) return
  if (location.hash.slice(1) === code) location.reload()
  else location.hash = code
})
addEventListener('hashchange', () => location.reload())

/** 이 폰의 임의 번호. 방마다 새로 만들고, 다른 방의 것은 지운다 */
function myToken(code: string): { token: string; returning: boolean } {
  const key = `lecture-feedback:${code}`
  try {
    const saved = localStorage.getItem(key)
    if (isToken(saved)) return { token: saved, returning: true }
    for (const k of Object.keys(localStorage)) if (k.startsWith('lecture-feedback:')) localStorage.removeItem(k)
    const token = makeToken()
    localStorage.setItem(key, token)
    return { token, returning: false }
  } catch {
    // 저장이 막힌 브라우저. 새로 고치면 새 사람으로 보인다.
    return { token: makeToken(), returning: false }
  }
}

function join(code: string) {
  const { token, returning } = myToken(code)
  let online = false
  let everOnline = false
  let round = 0
  let mine: Reaction | null = null
  /** 눌렀지만 서버 답을 못 받은 반응 */
  let wanted: { value: Reaction | null } | null = null
  /** 보냈지만 서버 답을 못 받은 질문. 다시 이어지면 같은 번호로 다시 보낸다 */
  let asking: { key: string; text: string } | null = null

  const send = (command: StudentCommand) => link.send(command)

  const link = createLink({
    open: () => new WebSocket(
      `${location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/join`, protocolsWith(token),
    ),
    onState(state, closeCode) {
      online = state === 'online'
      if (state === 'online') {
        everOnline = true
        $('message').hidden = true
        $('live').hidden = false
        if (asking) send({ type: 'ask', ...asking })
      }
      if (state === 'ended') {
        if (closeCode === CLOSE.CLOSED || everOnline || returning) {
          showMessage('강의방이 닫혔습니다', '참여해 주셔서 고맙습니다. 이 화면은 닫아도 됩니다.')
        } else showMessage('강의방을 찾을 수 없습니다', '코드가 잘못됐거나 이미 닫힌 강의방입니다.', true)
        return
      }
      wanted = null
      render()
    },
    onMessage(m: StudentMessage) {
      switch (m.type) {
        case 'me': {
          const reset = round > 0 && m.round !== round
          const refused = wanted !== null && !reset && wanted.value !== m.reaction
          const cancelled = mine !== null && m.reaction === null
          round = m.round
          mine = m.reaction
          wanted = null
          $('reaction-status').textContent = reset ? '강사가 반응을 새로 받습니다. 지금은 어떤지 눌러 주세요.'
            : refused ? '너무 빨리 눌렀습니다. 잠시 뒤 다시 눌러 주세요.'
            : mine ? `‘${NAMES[mine]}’를 보냈습니다. 한 번 더 누르면 취소됩니다.`
            : cancelled ? '반응을 취소했습니다.' : ''
          break
        }
        case 'full':
          wanted = null
          $('reaction-status').textContent = '참여 인원이 가득 차 반응을 보낼 수 없습니다.'
          break
        case 'asked':
          if (m.key !== asking?.key) return
          asking = null
          question.value = ''
          $('ask-status').className = 'status'
          $('ask-status').textContent = '질문을 보냈습니다.'
          break
        case 'askFailed':
          if (m.key !== asking?.key) return
          asking = null
          askError(m.error, m.waitMs)
          break
      }
      render()
    },
  })

  function askError(error: AskError, waitMs = 0) {
    $('ask-status').className = 'status error'
    $('ask-status').textContent = {
      empty: '질문을 적어 주세요.',
      long: `질문은 ${QUESTION_MAX}자까지 보낼 수 있습니다.`,
      wait: `${Math.ceil(waitMs / 1000)}초 뒤에 다시 보내 주세요.`,
      limit: '보낼 수 있는 질문을 모두 썼습니다.',
      full: '강의방에 질문이 가득 차 보낼 수 없습니다.',
    }[error]
  }

  function render() {
    const shown = wanted ? wanted.value : mine
    for (const [value, button] of Object.entries(buttons)) {
      button.setAttribute('aria-pressed', String(shown === value))
      button.disabled = !online
    }
    const length = [...cleanText(question.value)].length
    $('count').textContent = `${length}/${QUESTION_MAX}`
    $('count').classList.toggle('error', length > QUESTION_MAX)
    question.readOnly = asking !== null
    sendButton.disabled = !online
    sendButton.textContent = asking ? '보내는 중' : '질문 보내기'
    $('offline').hidden = online || !everOnline
  }

  for (const [value, button] of Object.entries(buttons) as [Reaction, HTMLButtonElement][]) {
    button.addEventListener('click', () => {
      if (wanted) return
      const next = mine === value ? null : value
      if (send({ type: 'react', value: next, round })) wanted = { value: next }
      render()
    })
  }

  question.addEventListener('input', () => {
    $('ask-status').textContent = ''
    render()
  })
  $('ask-form').addEventListener('submit', (event) => {
    event.preventDefault()
    if (asking || !online) return
    const text = cleanText(question.value)
    if (!text || [...text].length > QUESTION_MAX) {
      askError(text ? 'long' : 'empty')
      question.focus()
      return
    }
    asking = { key: makeToken(), text }
    $('ask-status').textContent = ''
    send({ type: 'ask', ...asking })
    render()
  })

  document.addEventListener('visibilitychange', () => { if (!document.hidden) link.wake() })
  addEventListener('pageshow', (event) => { if (event.persisted) link.wake() })
  addEventListener('online', () => link.wake())
  const started = Date.now()
  setInterval(() => {
    link.tick()
    if (!everOnline && !$('message').hidden && $('code-form').hidden && Date.now() - started > 8000) {
      $('message-text').textContent = '연결이 늦어지고 있습니다. 와이파이나 인터넷 연결을 확인해 주세요.'
    }
  }, 1000)
  link.tick()
}

// 노트북 서버는 암호화되지 않은 http로 연결한다.
$('unencrypted').hidden = location.protocol === 'https:'

const code = parseCode(location.hash.slice(1))
if (code) join(code)
else if (location.hash.length > 1) showMessage('코드가 올바르지 않습니다', '강사 화면의 코드를 직접 넣어 주세요.', true)
else showMessage('강의 반응판', '강의가 어떤지 알려 주고 질문을 보낼 수 있습니다. 이름은 묻지 않습니다.', true)

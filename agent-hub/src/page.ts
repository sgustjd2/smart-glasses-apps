// 폰과 컴퓨터 화면. 에이전트를 골라 묻고 답을 읽는다. 새 답이 아래에 쌓인다.
import { createSetup } from './setup.ts'
import type { Board, Job } from './types.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const time = new Intl.DateTimeFormat('ko', { hour: 'numeric', minute: '2-digit' })
const date = new Intl.DateTimeFormat('ko', { month: 'long', day: 'numeric', weekday: 'long' })
const LAST_AGENT = 'agentHub.agent'
/** 맨 아래에서 이만큼 안에 있으면 새 답을 따라 내려간다 */
const NEAR_PX = 120

const el = (tag: string, className: string, ...children: (Node | string)[]) => {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

/** 마크다운 링크와 주소는 누를 수 있게 하고, 굵게 표시는 뺀다. 에이전트의 글은 HTML로 해석하지 않는다 */
function richText(raw: string): (Node | string)[] {
  const out: (Node | string)[] = []
  const text = raw.replace(/\*\*|`/g, '').replace(/^#+\s+/gm, '')
  let from = 0
  for (const m of text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>)\]]+/g)) {
    const link = Object.assign(document.createElement('a'), { href: m[2] ?? m[0], textContent: m[1] ?? m[0], target: '_blank', rel: 'noopener noreferrer' })
    out.push(text.slice(from, m.index), link)
    from = m.index + m[0].length
  }
  out.push(text.slice(from))
  return out
}

const length = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초` }

/** ask 보냈으면 빈 글, 아니면 까닭을 돌려준다 */
export function createPage(ask: (agent: string, question: string) => Promise<string>) {
  const input = $<HTMLTextAreaElement>('question')
  const send = $<HTMLButtonElement>('send')
  const thread = $('thread')
  const renderSetup = createSetup()
  const items = new Map<string, { of: string; node: HTMLElement }>()
  let agentsShown = ''
  let orderShown = ''
  let sending = false
  let goDown = true

  const chosen = () => document.querySelector<HTMLInputElement>('input[name=agent]:checked')?.value
  const ready = () => { send.disabled = sending || !input.value.trim() || !chosen() }
  function write(text: string) {
    input.value = text
    ready()
    input.focus()
  }

  function itemOf(job: Job): HTMLElement {
    const news = !job.question
    const li = el('li', `job ${job.state}${news ? ' news panel' : ''}`)
    if (!news) li.append(el('p', 'question', job.question))
    const meta = el('p', 'meta', el('b', '', job.from))
    li.append(meta)
    if (job.state === 'running') meta.append(el('span', 'elapsed'))
    else {
      meta.append(news ? `이 보낸 소식 · ${time.format(job.at)}` : ` · ${time.format(job.at)} · ${length(job.endedAt - job.at)}`)
      li.append(el('p', 'answer', ...richText(job.answer)))
    }
    if (job.state === 'failed') {
      const again = el('button', 'btn again', '질문 다시 적기') as HTMLButtonElement
      again.type = 'button'
      again.addEventListener('click', () => write(job.question))
      li.append(again)
    }
    return li
  }

  function renderJobs(board: Board) {
    const jobs = [...board.jobs].reverse()
    const near = thread.scrollHeight - thread.scrollTop - thread.clientHeight < NEAR_PX
    let changed = false
    const rows: HTMLElement[] = []
    let day = ''
    for (const job of jobs) {
      const today = date.format(job.at)
      if (today !== day) { day = today; rows.push(el('li', 'day', today)) }
      const of = JSON.stringify(job)
      let item = items.get(job.id)
      // 바뀐 것만 다시 만들어, 글을 고르거나 읽는 중에 끊기지 않게 한다.
      if (item?.of !== of) {
        const node = itemOf(job)
        item?.node.replaceWith(node)
        item = { of, node }
        items.set(job.id, item)
        changed = true
      }
      rows.push(item.node)
    }
    const order = jobs.map((j) => j.id).join()
    if (order !== orderShown) { orderShown = order; $('jobs').replaceChildren(...rows) }
    for (const job of jobs) if (job.state === 'running') items.get(job.id)!.node.querySelector('.elapsed')!.textContent = ` 답을 찾는 중 · ${length(Date.now() - job.at)}`
    $('empty').hidden = jobs.length > 0
    if (changed && (near || goDown)) thread.scrollTop = thread.scrollHeight
    if (changed) goDown = false
  }

  function renderAgents(board: Board) {
    const agents = JSON.stringify(board.agents)
    if (agents === agentsShown) return
    agentsShown = agents
    const last = localStorage.getItem(LAST_AGENT)
    const first = board.agents.some((a) => a.id === last) ? last : board.agents[0]?.id
    $('agents').replaceChildren(...board.agents.map(({ id, name }) => {
      const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'agent', value: id, checked: id === first })
      return el('label', 'btn chip', radio, name)
    }))
    ready()
  }

  $('agents').addEventListener('change', () => { localStorage.setItem(LAST_AGENT, chosen() ?? ''); ready() })
  $('examples').addEventListener('click', (e) => { if (e.target instanceof HTMLButtonElement) write(e.target.textContent!) })
  input.addEventListener('input', ready)
  // 컴퓨터에서는 Enter로 보내고 Shift+Enter로 줄을 바꾼다. 폰의 Enter는 줄바꿈이다.
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !matchMedia('(pointer: fine)').matches) return
    e.preventDefault()
    if (!send.disabled) $<HTMLFormElement>('form').requestSubmit()
  })
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const agent = chosen()
    const question = input.value.trim()
    if (!agent || !question || sending) return
    sending = true
    ready()
    const problem = await ask(agent, question)
    sending = false
    $('form-status').textContent = problem
    if (!problem) {
      goDown = true
      if (input.value.trim() === question) input.value = ''
    }
    ready()
  })
  // 아이폰은 키보드가 올라와도 화면 높이가 그대로여서 남은 높이를 직접 잰다.
  const fit = () => {
    document.documentElement.style.setProperty('--height', `${visualViewport!.height}px`)
    window.scrollTo(0, 0)
  }
  visualViewport?.addEventListener('resize', fit)

  return {
    render(board: Board | null, offline: boolean) {
      const status = offline ? '연결 안 됨' : board ? '연결됨' : '연결하는 중'
      const connection = $('connection')
      if (connection.textContent !== status) {
        connection.textContent = status
        connection.className = offline ? 'sub off' : board ? 'sub on' : 'sub'
        $('form-status').textContent = offline ? '컴퓨터가 켜져 있는지, Tailscale이 연결됐는지 확인하세요.' : ''
      }
      if (!board) return
      renderAgents(board)
      renderJobs(board)
      renderSetup(board)
    },
    showGlassesHelp() { $('glasses-help').hidden = false },
  }
}

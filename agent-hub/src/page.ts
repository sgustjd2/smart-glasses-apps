// 폰과 컴퓨터 화면. 에이전트를 골라 묻고 답을 읽는다.
import type { Board, Job } from './types.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const time = new Intl.DateTimeFormat('ko', { hour: 'numeric', minute: '2-digit' })

function itemOf(job: Job): HTMLLIElement {
  const li = document.createElement('li')
  const add = (tag: string, className: string, text: string) => { const el = document.createElement(tag); el.className = className; el.textContent = text; li.append(el) }
  add('p', 'note', `${job.from} · ${time.format(job.at)}`)
  if (job.question) add('p', 'question', job.question)
  add('p', job.state === 'failed' ? 'answer error' : job.state === 'running' ? 'answer note' : 'answer', job.state === 'running' ? '답을 기다리는 중입니다' : job.answer)
  return li
}

/** ask 보냈으면 빈 글, 아니면 까닭을 돌려준다 */
export function createPage(ask: (agent: string, question: string) => Promise<string>) {
  const input = $<HTMLTextAreaElement>('question')
  const send = $<HTMLButtonElement>('send')
  let agentsShown = ''
  let jobsShown = ''

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const agent = document.querySelector<HTMLInputElement>('input[name=agent]:checked')?.value
    const question = input.value.trim()
    if (!agent || !question || send.disabled) return
    send.disabled = true
    const problem = await ask(agent, question)
    send.disabled = false
    $('form-status').textContent = problem
    if (!problem && input.value.trim() === question) input.value = ''
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) $<HTMLFormElement>('form').requestSubmit()
  })

  return {
    render(board: Board | null, offline: boolean) {
      const status = offline ? '내 컴퓨터에 연결되지 않습니다. 컴퓨터가 켜져 있는지, Tailscale이 연결됐는지 확인하세요.' : ''
      if ($('connection').textContent !== status) $('connection').textContent = status
      if (!board) return
      const agents = JSON.stringify(board.agents)
      if (agents !== agentsShown) {
        agentsShown = agents
        $('agents').replaceChildren(...board.agents.map(({ id, name }, i) => {
          const label = document.createElement('label')
          const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'agent', value: id, defaultChecked: i === 0 })
          label.append(radio, name)
          return label
        }))
      }
      // 바뀌었을 때만 다시 그려 글을 고르거나 읽는 중에 끊기지 않게 한다.
      const jobs = JSON.stringify(board.jobs)
      if (jobs === jobsShown) return
      jobsShown = jobs
      $('empty').hidden = board.jobs.length > 0
      $('jobs').replaceChildren(...board.jobs.map(itemOf))
    },
    showGlassesHelp() { $('glasses-help').hidden = false },
  }
}

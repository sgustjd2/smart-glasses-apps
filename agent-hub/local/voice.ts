// Even AI의 음성 질문. OpenAI 호환 형식으로 받고 안경에 들어가는 길이로 답한다.
import type { Job } from '../src/types.ts'
import type { Agent } from './agents.ts'
import { Busy, type Hub } from './hub.ts'

/** 폰 앱이 끊기 전에 답한다. 공개 사례들의 대기 시간이 서로 달라 짧은 쪽에 맞췄다 */
const WAIT_MS = 20_000
/** 안경의 답 화면은 400~500자에서 잘린다는 보고가 있다 */
const LIMIT = 350
const RESULT = /^\s*결과(를|는)?(\s*좀)?(\s*(알려|보여|확인해?)\s*(줘|주세요)?)?[\s.?!]*$/
const NEW_TALK = /^\s*(새|새로운)\s*대화(\s*(시작|시작해|시작하자|하자))?(\s*(줘|주세요))?[\s.?!]*$/

export function spoken(raw: string): string {
  const text = raw.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*#+\s*/gm, '').replace(/[*`]+/g, '')
    .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
  const chars = [...text]
  return chars.length <= LIMIT ? text : `${chars.slice(0, LIMIT - 1).join('').trimEnd()}…`
}

/** "코덱스한테 물어봐"처럼 이름 뒤에 조사나 쉼표가 있을 때만 그 에이전트로 보낸다 */
export function route(text: string, agents: Agent[]): { agent: Agent; question: string } {
  for (const agent of agents) for (const name of agent.names) {
    if (!text.toLowerCase().startsWith(name.toLowerCase())) continue
    const rest = text.slice(name.length).match(/^(?:한테|에게|야|아|,)[\s,]+(.+)$/s)
    if (rest) return { agent, question: rest[1].trim() }
  }
  return { agent: agents[0], question: text }
}

const describe = (job: Job) => (job.state === 'running' ? `${job.from}에게 맡겼어요. 잠시 뒤 "결과 알려줘"라고 말해 주세요.` : spoken(job.answer))

/** agentId가 없으면 말 앞의 이름으로 고르고, 이름도 없으면 첫 에이전트에게 맡긴다 */
export async function answerVoice(hub: Hub, text: string, agentId?: string, waitMs = WAIT_MS): Promise<string> {
  if (RESULT.test(text)) {
    const job = hub.result(agentId)
    return !job ? '아직 맡긴 일이 없어요.' : job.state === 'running' ? `${job.from}가 아직 하는 중이에요.` : spoken(job.answer)
  }
  if (NEW_TALK.test(text)) {
    hub.forget(agentId)
    return '새 대화를 시작할게요.'
  }
  const { agent, question } = route(text, agentId ? hub.agents.filter((a) => a.id === agentId) : hub.agents)
  try {
    const job = await hub.wait(hub.ask(agent.id, question), waitMs)
    if (job.state === 'running') hub.promise(job)
    return describe(job)
  } catch (error) {
    if (error instanceof Busy) return error.message
    throw error
  }
}

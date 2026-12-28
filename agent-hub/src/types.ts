export type State = 'running' | 'done' | 'failed'
/** from 보낸 에이전트 이름, question이 비면 에이전트가 먼저 보낸 소식. promised 음성에 "맡겼어요"라고 답해 결과를 기다리는 일 */
export type Job = { id: string; agent: string; from: string; question: string; state: State; answer: string; at: number; endedAt: number; promised?: boolean }
export type AgentInfo = { id: string; name: string }
export type Board = { agents: AgentInfo[]; jobs: Job[] }

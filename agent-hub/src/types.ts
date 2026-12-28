export type State = 'running' | 'done' | 'failed'
/** from 보낸 에이전트 이름, question이 비면 에이전트가 먼저 보낸 소식. promised 음성에 "맡겼어요"라고 답해 결과를 기다리는 일 */
export type Job = { id: string; agent: string; from: string; question: string; state: State; answer: string; at: number; endedAt: number; promised?: boolean }
/** call 음성에서 부르는 이름 */
export type AgentInfo = { id: string; name: string; call: string }
/** voice 안경 음성 주소가 열려 있는지, missing 저절로 찾지만 아직 없는 에이전트 */
export type Board = { agents: AgentInfo[]; jobs: Job[]; voice: boolean; missing: { id: string; name: string; how: string }[] }

// 화면을 확인할 때 쓰는 가상 에이전트. 실제 AI를 부르지 않는다.
import type { Agent } from './agents.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const demoAgents = (): Agent[] => [
  { id: 'hermes', name: 'Hermes', names: ['헤르메스'], ask: async () => { await wait(1500); return { text: '오늘 할 일은 세 가지입니다.\n1. 오전 10시 강의 자료 확인\n2. 점심 전에 견적서 회신\n3. 오후 4시 치과' } } },
  { id: 'claude', name: 'Claude Code', names: ['클로드'], ask: async () => { await wait(4000); return { text: '스마트 안경은 폰과 블루투스로 이어지고, 인터넷 요청은 폰이 보냅니다. '.repeat(12).trim() } } },
  { id: 'codex', name: 'Codex', names: ['코덱스'], ask: async () => { await wait(1000); throw new Error('가상 오류') } },
]

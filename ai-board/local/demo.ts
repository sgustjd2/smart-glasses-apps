// 화면을 볼 때 쓰는 가상 작업
import type { Run } from './claude.ts'

export const demoRun: Run = async () => JSON.stringify([
  { sessionId: 'a', name: '강의 자료 정리', cwd: '/demo/lecture', status: 'busy' },
  { sessionId: 'b', name: '홈페이지 고치기', cwd: '/demo/homepage', status: 'waiting', waitingFor: 'permission prompt' },
  { sessionId: 'c', name: '월말 보고서', cwd: '/demo/report', status: 'idle' },
  { sessionId: 'd', name: '안경 앱 만들기', cwd: '/demo/glasses', status: 'waiting', waitingFor: 'input needed' },
  { sessionId: 'e', name: '사진 정리', cwd: '/demo/photos', status: 'idle' },
])

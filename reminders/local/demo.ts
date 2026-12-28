// 화면을 볼 때 쓰는 가상 할 일. 맥의 미리 알림은 건드리지 않는다.
import type { Speech } from './api.ts'
import { ADD, type Run } from './mac.ts'

export function demoRun(now = Date.now()): Run {
  const day = (d: number, h = 0) => new Date(new Date(now).setHours(h, 0, 0, 0) + d * 86_400_000).getTime()
  let rows = [
    { id: 'a', title: '강의 자료 올리기', list: '강의', due: day(1) },
    { id: 'b', title: '세금계산서 보내기', list: '업무', due: day(-1) },
    { id: 'c', title: '우유 사기', list: '장보기', due: null },
    { id: 'd', title: '수강생 질문 답하기', list: '강의', due: day(0, 23) },
    { id: 'e', title: '치과 예약 전화', list: '개인', due: day(3) },
  ]
  return async (script, args) => {
    if (script === ADD) {
      const id = `new${rows.length}`
      rows = [...rows, { id, title: args[0], list: '개인', due: null }]
      return id
    }
    if (args.length) rows = rows.filter((r) => r.id !== args[0])
    return JSON.stringify(rows)
  }
}

export const demoSpeech: Speech = { start: async () => {}, transcribe: async () => '세금계산서 보내기.' }

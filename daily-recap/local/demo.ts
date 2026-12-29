// 화면을 볼 때 쓰는 가상의 하루. 내 기록은 읽지 않는다.
import type { Recap } from '../src/recap.ts'

/** 저녁에 본 하루로 만들어, 지난 일정이 앞으로의 시각으로 보이지 않게 한다 */
export function demoRecap(today = Date.now()): Recap {
  const at = (h: number, m = 0) => new Date(today).setHours(h, m, 0, 0)
  const now = at(18, 20)
  return {
    at: now,
    events: { value: [{ title: '팀 회의', start: at(9), allDay: false }, { title: '점심 약속', start: at(12), allDay: false }, { title: '강의', start: at(16), allDay: false }] },
    done: { value: ['강의 자료 올리기', '세금계산서 보내기', '수강생 질문 답하기'] },
    left: { value: ['치과 예약 전화', '우유 사기'] },
    meetings: { value: [{ title: '과정 개편 논의', at: at(9, 2), summary: '[정한 것]\n- 4주 과정으로 줄인다\n[할 일]\n- 목차 초안을 금요일까지 쓴다', busy: false }] },
    spent: { value: [{ shop: '김밥집', total: 9000, at: at(12, 40) }, { shop: '카페', total: 5500, at: at(15, 10) }] },
    line: '회의에서 과정을 4주로 줄이기로 했고, 강의 자료와 세금계산서를 끝냈습니다.',
  }
}

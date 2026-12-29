// 화면을 볼 때 쓰는 지어낸 기사. 인터넷에 묻지 않는다.
import type { News } from '../src/news.ts'

export function demoNews(now = Date.now()): News {
  const item = (n: number, title: string, press: string, minutes: number) => ({ id: `demo${n}`, title, press, at: now - minutes * 60_000 })
  return {
    at: now, old: false,
    items: [
      item(1, '내년 지역 도서관 운영 시간 늘린다, 평일 밤 10시까지 시범 운영', '가상일보', 20),
      item(2, '주말 전국 맑고 일교차 커', '예시신문', 45),
      item(3, '시내버스 새 노선 다음 달부터 운행', '시험방송', 90),
    ],
  }
}

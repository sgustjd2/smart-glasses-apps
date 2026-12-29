// 앱 하나의 등록 정보. 모두 글자 그대로 보여 준다(HTML이나 마크다운으로 읽지 않는다).
// 준비물과 순서에 적은 https:// 주소만 누를 수 있는 링크가 된다.
// 저장된 앱이 분류 이름을 글자로 갖고 있어, 있는 이름은 바꾸지 않는다. 좁은 화면에는 가운뎃점 앞만 보인다.
export const CATEGORIES = ['강의·회의', '여행·외국어', '장보기·집안일', '외출·모임', '일정·업무', '교통·날씨', '건강·운동', '공부·독서', '놀이·취미', '개발·AI', '접근성·도움', '기타'] as const

export type Category = (typeof CATEGORIES)[number]

export type InstallKind = 'hub' | 'qr' | 'beta' | 'kit' | 'laptop' | 'self'

export type Install = {
  kind: InstallKind
  /** 이 방법을 고르기 전에 알아야 할 한 문장 */
  note: string
  needs: string[]
  steps: string[]
  /** 받을 파일이나 안내 페이지 */
  link?: { label: string; url: string }
  /** QR에 넣을 주소. 실제로 올려 둔 앱만 적는다 */
  qr?: string
}

export type App = {
  id: string
  name: string
  summary: string
  category: Category
  version: string
  author: string
  source: string
  /** 목록에 보일 짧은 확인 상태 */
  status: string
  checked: string[]
  unchecked: string[]
  /** 쓰기 전에 꼭 알아야 할 주의. 없을 수 있다 */
  caution?: string
  controls: [key: string, action: string][]
  usage: string[]
  installs: Install[]
  troubles: [problem: string, fix: string][]
  privacy: string[]
  /** 이번 버전에서 바뀐 점 */
  changes?: string[]
  /** 처음부터 있던 앱은 버전을 낸 날, 올린 앱은 마지막으로 승인한 때(초) */
  updated?: number
  /** 폰 화면 그림의 설명. 그림이 없으면 비운다 */
  phone: string
}

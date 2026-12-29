import type { Draft } from './draft.ts'
import type { App } from './types.ts'

export type Counts = { favorites: number; downloads: number; /** 평균 별점. 화면에서만 합쳐 넣는다 */ rating?: number }
export type Stars = { n: number; average: number }
export type Rating = { id: number; login: string; stars: number; body: string; at: number; mine: boolean }
/** write는 리뷰를 쓸 수 있는지, maker는 내가 만든 앱인지 */
export type Ratings = { list: Rating[]; write: boolean; maker: boolean; admin: boolean }
export const FEEDBACK_KINDS = ['이런 것이 있으면 좋겠어요', '잘 안 돼요', '궁금한 것이 있어요', '그 밖의 의견']
export type Feedback = { id: number; login: string; kind: string; body: string; at: number; reply: string; replied: number | null }

export type InviteStatus = 'waiting' | 'sent' | 'returned'
/** 관리자가 볼 초대 요청 */
export type InviteRequest = { id: number; app: string; name: string; login: string; email: string; at: number }

/** 서버와 화면이 주고받는 상태 */
export type State = {
  me: { /** 닉네임 */ login: string; /** 연결한 GitHub 아이디 */ github: string | null; admin: boolean; /** 정지 사유 */ banned: string | null } | null
  /** 쓸 수 있는 로그인. 준비되지 않았으면 null */
  login: 'github' | 'test' | null
  favorites: string[]
  /** 내가 요청한 초대 */
  invites: Record<string, InviteStatus>
  /** 관리자에게만: 처리하지 않은 초대 요청의 수 */
  invited: number
  counts: Record<string, Counts>
  /** 앱별 평균 별점과 리뷰 수 */
  stars: Record<string, Stars>
  /** 관리자에게만: 답하지 않은 의견의 수 */
  feedback: number
  /** 관리자에게만: 승인을 기다리는 앱의 수 */
  pending: number
  /** 관리자에게만: 처리하지 않은 신고가 있는 앱의 수 */
  reports: number
}

/** 공개된 앱 하나 */
export type Published = { id: string; rev: string; login: string; data: Draft; phone: boolean; /** 마지막으로 승인한 때(초). 기록이 없으면 null */ updated: number | null }
export type Submission = Published & { status: 'pending' | 'rejected'; reason: string }
/** hidden은 GitHub 아이디가 바뀌어 내려 둔 앱 */
/** 내가 쓴 리뷰. 지금 볼 수 없는 앱이면 name이 null */
export type MyReview = { app: string; name: string | null; stars: number; body: string; at: number }
export type Mine = { apps: (Published & { hidden: boolean })[]; submissions: Submission[]; reviews: MyReview[] }
/** 관리자가 볼 신청. before는 지금 공개된 내용 */
export type Review = Submission & { before: Draft | null; images: { glasses: boolean; phone: boolean } }

/** 받는 파일이 있는 방법. 이 링크를 누른 것만 센다. */
export const isDownload = (kind: string) => kind === 'kit' || kind === 'laptop'
export const hasDownload = (app: Pick<App, 'installs'> | Draft) => app.installs.some((install) => isDownload(install.kind))

export const REPORT_REASONS = ['작동하지 않아요', '설명과 달라요', '위험한 링크나 파일이 있어요', '개인정보가 드러나요', '남의 것을 가져왔어요', '그 밖의 문제']
export type Member = { id: number; login: string; github: string | null; joined: number | null; seen: number | null; apps: number; banned: string | null; /** 계정은 지웠고 정지 기록만 남음 */ left: boolean; admin: boolean }
export type Members = { list: Member[]; more: boolean }
/** hidden은 지금 목록에 보이지 않는 올린 앱 */
export type Report = { id: string; name: string; builtIn: boolean; hidden: boolean; login: string; reason: string; detail: string; at: number }
export type LogEntry = { at: number; action: string; target: string; reason: string }

export const rated = (stars?: Stars) => (stars ? `평점 ${stars.average.toFixed(1)} · 리뷰 ${stars.n}` : '')

/** 초를 날짜로. 기록이 생기기 전 것은 비어 있다. */
export const day = (seconds: number | null) => (seconds ? new Date(seconds * 1000).toLocaleDateString('ko-KR') : '기록 없음')

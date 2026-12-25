import type { Draft } from './draft.ts'
import type { App } from './types.ts'

export type Counts = { favorites: number; downloads: number }

/** 서버와 화면이 주고받는 상태 */
export type State = {
  me: { login: string; admin: boolean } | null
  /** 쓸 수 있는 로그인. 준비되지 않았으면 null */
  login: 'github' | 'test' | null
  favorites: string[]
  counts: Record<string, Counts>
  /** 관리자에게만: 승인을 기다리는 앱의 수 */
  pending: number
}

/** 공개된 앱 하나 */
export type Published = { id: string; rev: string; login: string; data: Draft; phone: boolean }
export type Submission = Published & { status: 'pending' | 'rejected'; reason: string }
/** hidden은 GitHub 아이디가 바뀌어 내려 둔 앱 */
export type Mine = { apps: (Published & { hidden: boolean })[]; submissions: Submission[] }
/** 관리자가 볼 신청. before는 지금 공개된 내용 */
export type Review = Submission & { before: Draft | null; images: { glasses: boolean; phone: boolean } }

/** 받는 파일이 있는 방법. 이 링크를 누른 것만 센다. */
export const isDownload = (kind: string) => kind === 'kit' || kind === 'laptop'
export const hasDownload = (app: Pick<App, 'installs'> | Draft) => app.installs.some((install) => isDownload(install.kind))

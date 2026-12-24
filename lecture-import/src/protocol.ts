// 서버와 앱이 주고받는 모양
export type { Lecture, Section } from './convert.ts'
export type LectureItem = { id: string; title: string; editedAt: string | null }
/** 서버가 알려 주는 실패 종류 */
export type ErrorCode = 'key' | 'token' | 'not_found' | 'busy' | 'too_big' | 'notion' | 'internal'

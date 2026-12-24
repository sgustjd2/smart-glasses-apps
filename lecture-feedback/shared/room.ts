// 강의방 규칙. 서버와 화면을 모르며, 현재 시각(now)은 항상 밖에서 받는다.
import { type AskError, type Counts, type HostQuestion, QUESTION_MAX, type Reaction } from './protocol.ts'

export const LIMITS = {
  people: 300,
  questions: 200,
  asksPerPerson: 10,
  askGapMs: 15_000,
  reactGapMs: 1000,
}

type Person = {
  reaction: Reaction | null
  reactedAt: number
  asks: number
  askedAt: number
  /** 마지막 질문에 폰이 붙인 번호. 답을 못 받아 다시 보낸 질문을 알아본다 */
  lastKey: string
}

export type Room = {
  hostHash: string
  openedAt: number
  expiresAt: number
  round: number
  nextId: number
  /** 폰마다 만든 임의 번호로 찾는다. 이름이나 IP가 아니다 */
  people: Record<string, Person>
  questions: HostQuestion[]
}

export const createRoom = (hostHash: string, now: number, expiresAt: number): Room => ({
  hostHash, openedAt: now, expiresAt, round: 1, nextId: 1, people: {}, questions: [],
})

export const isExpired = (r: Room, now: number) => now >= r.expiresAt
export const isHost = (r: Room, hash: string) => hash === r.hostHash

/** 처음 온 사람이면 자리를 만든다. 자리가 없으면 null */
function personOf(r: Room, token: string): Person | null {
  if (!r.people[token]) {
    if (Object.keys(r.people).length >= LIMITS.people) return null
    r.people[token] = { reaction: null, reactedAt: 0, asks: 0, askedAt: 0, lastKey: '' }
  }
  return r.people[token]
}

export const reactionOf = (r: Room, token: string): Reaction | null => r.people[token]?.reaction ?? null

export function react(
  r: Room, token: string, value: Reaction | null, round: number, now: number,
): 'changed' | 'same' | 'stale' | 'wait' | 'full' {
  if (round !== r.round) return 'stale'
  if (reactionOf(r, token) === value) return 'same'
  const person = personOf(r, token)
  if (!person) return 'full'
  if (now - person.reactedAt < LIMITS.reactGapMs) return 'wait'
  person.reaction = value
  person.reactedAt = now
  return 'changed'
}

export function counts(r: Room): Counts {
  const all = Object.values(r.people)
  return {
    ok: all.filter((p) => p.reaction === 'ok').length,
    hard: all.filter((p) => p.reaction === 'hard').length,
    round: r.round,
  }
}

/** 강사가 본 회차가 지금 회차일 때만 넘긴다. 두 번 눌려도 한 번만 바뀐다 */
export function newRound(r: Room, round: number): boolean {
  if (round !== r.round) return false
  r.round++
  for (const p of Object.values(r.people)) p.reaction = null
  return true
}

/** 한 줄로 만들고, 보이지 않는 제어 문자와 글 방향을 뒤집는 문자를 뺀다 */
export function cleanText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cs}\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu, '')
    .trim()
}

export function ask(
  r: Room, token: string, key: string, raw: string, now: number,
): { ok: true; added: boolean } | { ok: false; error: AskError; waitMs?: number } {
  if (r.people[token]?.lastKey === key) return { ok: true, added: false }
  const text = cleanText(raw)
  if (!text) return { ok: false, error: 'empty' }
  if ([...text].length > QUESTION_MAX) return { ok: false, error: 'long' }
  if (r.questions.length >= LIMITS.questions) return { ok: false, error: 'full' }
  const person = personOf(r, token)
  if (!person) return { ok: false, error: 'full' }
  if (person.asks >= LIMITS.asksPerPerson) return { ok: false, error: 'limit' }
  const waitMs = person.askedAt + LIMITS.askGapMs - now
  if (waitMs > 0) return { ok: false, error: 'wait', waitMs }
  person.asks++
  person.askedAt = now
  person.lastKey = key
  r.questions.push({ id: r.nextId++, text, done: false, hidden: false })
  return { ok: true, added: true }
}

export const hostQuestions = (r: Room): HostQuestion[] => r.questions

function setFlag(r: Room, id: number, flag: 'done' | 'hidden', value: boolean): boolean {
  const q = r.questions.find((x) => x.id === id)
  if (!q || q[flag] === value) return false
  q[flag] = value
  return true
}
export const setDone = (r: Room, id: number, value: boolean) => setFlag(r, id, 'done', value)
export const setHidden = (r: Room, id: number, value: boolean) => setFlag(r, id, 'hidden', value)

export function removeQuestion(r: Room, id: number): boolean {
  const before = r.questions.length
  r.questions = r.questions.filter((q) => q.id !== id)
  return r.questions.length < before
}

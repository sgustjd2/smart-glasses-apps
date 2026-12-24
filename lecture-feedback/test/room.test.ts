import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ask, cleanText, counts, createRoom, hostQuestions, isExpired, isHost, LIMITS, newRound, react, reactionOf,
  removeQuestion, setDone, setHidden,
} from '../shared/room.ts'
import { makeCode, makeToken, parseCode, QUESTION_MAX, tokenFrom, protocolsWith } from '../shared/protocol.ts'

const T = 1_800_000_000_000
const HOUR = 3_600_000
const room = () => createRoom('hash', T, T + 12 * HOUR)
const key = (n: number) => String(n).padStart(32, '0')
const [A, B] = [key(1), key(2)]

test('방은 만료 시각부터 닫힌 것으로 본다', () => {
  assert.equal(isExpired(room(), T), false)
  assert.equal(isExpired(room(), T + 12 * HOUR - 1), false)
  assert.equal(isExpired(room(), T + 12 * HOUR), true)
})

test('강사 비밀값의 해시가 같아야 강사다', () => {
  assert.equal(isHost(room(), 'hash'), true)
  assert.equal(isHost(room(), 'hasj'), false)
  assert.equal(isHost(room(), ''), false)
})

test('한 사람은 반응 하나. 바꾸거나 취소할 수 있다', () => {
  const r = room()
  assert.equal(react(r, A, 'hard', 1, T), 'changed')
  assert.equal(react(r, B, 'hard', 1, T), 'changed')
  assert.deepEqual(counts(r), { ok: 0, hard: 2, round: 1 })
  assert.equal(react(r, A, 'hard', 1, T + 5000), 'same')
  assert.deepEqual(counts(r), { ok: 0, hard: 2, round: 1 })
  assert.equal(react(r, A, 'ok', 1, T + 10_000), 'changed')
  assert.deepEqual(counts(r), { ok: 1, hard: 1, round: 1 })
  assert.equal(react(r, A, null, 1, T + 20_000), 'changed')
  assert.deepEqual(counts(r), { ok: 0, hard: 1, round: 1 })
})

test('다시 접속해도 자기 반응이 남아 있다', () => {
  const r = room()
  react(r, A, 'ok', 1, T)
  const restored = JSON.parse(JSON.stringify(r))
  assert.equal(reactionOf(restored, A), 'ok')
  assert.equal(reactionOf(restored, B), null)
})

test('반응 연타는 거절한다', () => {
  const r = room()
  react(r, A, 'ok', 1, T)
  assert.equal(react(r, A, 'hard', 1, T + LIMITS.reactGapMs - 1), 'wait')
  assert.equal(reactionOf(r, A), 'ok')
  assert.equal(react(r, A, 'hard', 1, T + LIMITS.reactGapMs), 'changed')
})

test('새로 받으면 0이 되고, 지난 회차의 늦은 반응은 세지 않는다', () => {
  const r = room()
  react(r, A, 'hard', 1, T)
  ask(r, A, key(100), '질문', T)
  assert.equal(newRound(r, 1), true)
  assert.deepEqual(counts(r), { ok: 0, hard: 0, round: 2 })
  assert.equal(reactionOf(r, A), null)
  assert.equal(react(r, B, 'hard', 1, T + 5000), 'stale')
  assert.deepEqual(counts(r), { ok: 0, hard: 0, round: 2 })
  assert.equal(react(r, B, 'ok', 2, T + 5000), 'changed')
  assert.equal(hostQuestions(r).length, 1, '질문은 남는다')
  assert.equal(newRound(r, 1), false, '두 번 눌려도 한 번만 넘어간다')
  // 새로 받기로 질문 제한이 풀리면 안 된다.
  assert.deepEqual(ask(r, A, key(101), '또', T + 1), { ok: false, error: 'wait', waitMs: LIMITS.askGapMs - 1 })
})

test('질문은 다듬고, 빈 질문과 긴 질문은 거절한다', () => {
  const r = room()
  assert.deepEqual(ask(r, A, key(100), '  포인터가\n\n왜   필요한가요? ', T), { ok: true, added: true })
  assert.deepEqual(hostQuestions(r), [{ id: 1, text: '포인터가 왜 필요한가요?', done: false, hidden: false }])
  assert.deepEqual(ask(r, B, key(101), ' \n\u200b ', T), { ok: false, error: 'empty' })
  assert.deepEqual(ask(r, B, key(102), '가'.repeat(QUESTION_MAX + 1), T), { ok: false, error: 'long' })
  assert.equal(ask(r, B, key(103), '가'.repeat(QUESTION_MAX), T).ok, true)
  assert.equal(hostQuestions(r).length, 2)
})

test('이모지는 한 글자로 세고, 방향 바꾸기·제어 문자는 뺀다', () => {
  assert.equal(cleanText('a\u202eb\u0000c\u2066d'), 'abcd')
  assert.equal(cleanText('<b>굵게</b>'), '<b>굵게</b>', '글자 그대로 둔다')
  const r = room()
  assert.equal(ask(r, A, key(100), '😀'.repeat(QUESTION_MAX), T).ok, true)
  assert.equal(cleanText('\ud800질문'), '질문', '짝이 없는 반쪽 글자')
})

test('같은 질문을 다시 보내면 한 번만 등록한다', () => {
  const r = room()
  ask(r, A, key(100), '질문', T)
  assert.deepEqual(ask(r, A, key(100), '질문', T + 1000), { ok: true, added: false })
  assert.equal(hostQuestions(r).length, 1)
})

test('질문 간격과 개수를 제한한다', () => {
  const r = room()
  ask(r, A, key(100), '하나', T)
  assert.deepEqual(ask(r, A, key(101), '둘', T + 5000), { ok: false, error: 'wait', waitMs: LIMITS.askGapMs - 5000 })
  assert.equal(ask(r, B, key(102), '다른 사람', T + 5000).ok, true)
  let now = T
  for (let i = 1; i < LIMITS.asksPerPerson; i++) {
    now += LIMITS.askGapMs
    assert.equal(ask(r, A, key(200 + i), '질문', now).ok, true)
  }
  assert.deepEqual(ask(r, A, key(300), '질문', now + HOUR), { ok: false, error: 'limit' })
})

test('방 전체 인원과 질문 수를 제한한다', () => {
  const r = room()
  for (let i = 0; i < LIMITS.people; i++) assert.equal(react(r, key(1000 + i), 'ok', 1, T), 'changed')
  assert.equal(react(r, A, 'ok', 1, T), 'full')
  assert.deepEqual(ask(r, A, key(1), '질문', T), { ok: false, error: 'full' })
  assert.equal(react(r, key(1000), 'hard', 1, T + 5000), 'changed', '이미 있던 사람은 계속 쓴다')

  const q = room()
  for (let i = 0; i < LIMITS.questions; i++) ask(q, key(1000 + i), key(i), '질문', T)
  assert.deepEqual(ask(q, A, key(1), '질문', T), { ok: false, error: 'full' })
})

test('가리기, 답변 완료는 되돌릴 수 있고 삭제는 내용을 없앤다', () => {
  const r = room()
  ask(r, A, key(100), '하나', T)
  ask(r, B, key(101), '비밀 둘', T)
  assert.equal(setHidden(r, 1, true), true)
  assert.equal(setHidden(r, 1, true), false, '바뀐 것이 없으면 false')
  assert.equal(setDone(r, 2, true), true)
  assert.deepEqual(hostQuestions(r).map((q) => [q.hidden, q.done]), [[true, false], [false, true]])
  setHidden(r, 1, false)
  setDone(r, 2, false)
  assert.deepEqual(hostQuestions(r).map((q) => [q.hidden, q.done]), [[false, false], [false, false]])
  assert.equal(removeQuestion(r, 2), true)
  assert.equal(removeQuestion(r, 2), false)
  assert.equal(setDone(r, 99, true), false)
  assert.ok(!JSON.stringify(r).includes('비밀'))
})

test('지운 질문의 번호를 다시 쓰지 않는다', () => {
  const r = room()
  ask(r, A, key(100), '하나', T)
  removeQuestion(r, 1)
  ask(r, B, key(101), '둘', T)
  assert.equal(hostQuestions(r)[0].id, 2)
})

test('질문에 보낸 사람을 남기지 않는다', () => {
  const r = room()
  ask(r, A, key(100), '하나', T)
  assert.ok(!JSON.stringify(r.questions).includes(A))
})

test('코드: 형식, 사람이 입력한 모양, 잘못된 값', () => {
  for (let i = 0; i < 500; i++) {
    const code = makeCode()
    assert.equal(parseCode(code), code)
  }
  assert.equal(parseCode(' b7k-m2x '), 'B7KM2X')
  for (const bad of ['', 'B7KM2', 'B7KM2XX', 'B7KM2O', '../../x', '가나다라마바']) assert.equal(parseCode(bad), null)
})

test('비밀값은 하위 프로토콜에서 읽고 형식이 틀리면 버린다', () => {
  const token = makeToken()
  assert.equal(tokenFrom(protocolsWith(token).join(', ')), token)
  for (const bad of [null, '', 'lecture-feedback', 't.', 't.xyz', `t.${token}0`]) assert.equal(tokenFrom(bad), null)
})

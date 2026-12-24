import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFlow } from '../src/flow.ts'
import { parseItems } from '../src/items.ts'
import { addItems, type AppState, currentList, deleteList, EMPTY, parseState, restart, saveList, setDone } from '../src/lists.ts'
import { TEMPLATES } from '../src/templates.ts'
import { glassesView } from '../src/view.ts'

const read = (t: string) => parseItems(t).items.map((i) => (i.group ? `${i.group}/` : '') + i.text)

test('줄, 쉼표, 여러 가지 표시를 읽는다', () => {
  assert.deepEqual(read('우유\n계란 30구, 대파\n1. 두부\n1. 라면\n☐ 김치\n- [ ] 쌀\n[x] 물\n✅ 휴지\n① 세제\n🥚 두유\n\n---'), ['우유', '계란 30구', '대파', '두부', '라면', '김치', '쌀', '물', '휴지', '세제', '두유'])
  assert.deepEqual(read('소고기 1,500원, 상비약(감기약, 소화제), 2절지'), ['소고기 1,500원', '상비약(감기약, 소화제)', '2절지'])
})
test('묶음과 제목', () => {
  const p = parseItems('부산 출장 준비물\n\n[전자기기]\n노트북\n충전기\n옷:\n셔츠\n서류: 신분증, 명함\n양말\n# 기타\n우산')
  assert.equal(p.title, '부산 출장 준비물')
  assert.deepEqual(p.items.map((i) => `${i.group}/${i.text}`), ['전자기기/노트북', '전자기기/충전기', '옷/셔츠', '서류/신분증', '서류/명함', '옷/양말', '기타/우산'])
  assert.deepEqual(read('숙소: 난바역\n장보기'), ['숙소: 난바역', '장보기'])
  for (const t of ['', '\n - \n', '출장 준비물']) assert.deepEqual(read(t), [], t)
})
test('줄 모양으로 묶음 이름을 알아본다', () => {
  assert.deepEqual(read('1. 의류\n- 속옷\n- 양말\n2. 세면도구\n- 칫솔'), ['의류/속옷', '의류/양말', '세면도구/칫솔'])
  assert.deepEqual(read('- 의류\n  - 셔츠\n  - 양말\n- 우산'), ['의류/셔츠', '의류/양말', '우산'])
  assert.deepEqual(read('■ 필수품\n여권\n■ 전자기기\n충전기'), ['필수품/여권', '전자기기/충전기'])
  assert.deepEqual(read('의류\n- 셔츠\n\n세면\n- 칫솔\n- 치약'), ['의류/셔츠', '세면/칫솔', '세면/치약'])
  assert.deepEqual(read('옷 - 셔츠, 바지\n• 우유 • 계란'), ['옷/셔츠', '옷/바지', '우유', '계란'])
  assert.deepEqual(read('의류\n\t• 셔츠\n\t• 양말\n1.우유\n2)계란\n1.5L 콜라'), ['의류/셔츠', '의류/양말', '우유', '계란', '1.5L 콜라'])
  // 묶음으로 오해해 챙길 것을 잃지 않는다
  assert.deepEqual(read('우유\n계란\n- 두부\n물'), ['우유', '계란', '두부', '물'])
  assert.deepEqual(read('■ 우유\n■ 계란\n물'), ['우유', '계란', '물'])
})
test('흔한 제목', () => {
  for (const [line, title] of [['✈️ 해외여행 준비물 ✈️', '해외여행 준비물'], ['이번주 장볼거', '이번주 장볼거'], ['출장 체크리스트 (2박 3일)', '출장 체크리스트 (2박 3일)']])
    assert.deepEqual([parseItems(`${line}\n여권`).title, read(`${line}\n여권`)], [title, ['여권']])
})
test('기본 목록은 모두 읽힌다', () => {
  for (const t of TEMPLATES) {
    const { title, items } = parseItems(t.text)
    assert.equal(title, '', t.name)
    assert.ok(items.length >= 5, t.name)
    assert.equal(new Set(items.map((i) => i.text)).size, items.length, t.name)
  }
})

test('고치거나 더해도 챙긴 표시가 남는다', () => {
  let s = saveList(EMPTY, null, '장보기', '우유\n계란\n우유')
  s = setDone(s, 1, 0, true)
  s = saveList(s, 1, '장보기', '대파\n우유\n계란\n우유')
  assert.deepEqual(currentList(s)!.items.map((e) => e.done), [false, true, false, false])
  s = addItems(s, 1, '두부, 물')
  assert.deepEqual(currentList(s)!.items.map((e) => e.text), ['대파', '우유', '계란', '우유', '두부', '물'])
  assert.equal(currentList(s)!.items[1].done, true)
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.ok(currentList(restart(s, 1))!.items.every((e) => !e.done))
  assert.equal(deleteList(saveList(s, null, '출장', '여권'), 2).current, 1)
  assert.throws(() => parseState('{}'))
  assert.deepEqual(currentList(addItems(saveList(EMPTY, null, '', '우유'), 1, '미술 준비물'))!.items.map((e) => e.text), ['우유', '미술 준비물'])
  // 더 담은 것 때문에 앞의 것이 묶음 이름으로 바뀌면 안 된다
  assert.deepEqual(currentList(addItems(saveList(EMPTY, null, '', '■ 우유'), 1, '물'))!.items.map((e) => e.text), ['우유', '물'])
})

function glasses(text: string) {
  let s: AppState = saveList(EMPTY, null, '장보기', text)
  let at: number | null = null
  const flow = createFlow()
  return {
    go(action: Parameters<typeof flow>[2], now: number) {
      const r = flow(currentList(s)!.items, at, action, now)
      at = r.at
      if (r.mark) s = setDone(s, 1, r.mark.i, r.mark.done)
      return glassesView(currentList(s), at)
    },
    done: () => currentList(s)!.items.filter((e) => e.done).map((e) => e.text),
  }
}
test('누르면 챙기고 다음으로, 건너뛴 것은 다시 나온다', () => {
  const g = glasses('우유\n계란\n대파')
  assert.equal(g.go('next', 0).body, '□ 계란')
  const v = g.go('tap', 1000)
  assert.deepEqual([v.status, v.before, v.body, v.next], ['1/3 · 장보기', '■ 계란', '□ 대파', '□ 우유'])
  assert.equal(g.go('tap', 2000).body, '□ 우유')
  assert.equal(g.go('tap', 3000).body, '모두 챙겼습니다')
  assert.equal(g.go('next', 4000).body, '모두 챙겼습니다')
  g.go('tap', 5000)
  assert.deepEqual(g.done(), ['우유', '계란', '대파'])
})
test('잘못 누르면 위로 밀어 되돌린다', () => {
  const g = glasses('우유\n계란\n대파')
  g.go('tap', 0)
  assert.deepEqual([g.go('prev', 1000).body, g.go('prev', 2000).hint], ['■ 우유', '누르면 되돌리기'])
  assert.equal(g.go('tap', 3000).body, '□ 우유')
  assert.deepEqual(g.done(), [])
})
test('두 번 눌러 끝낼 때 챙긴 것으로 남지 않는다', () => {
  const g = glasses('우유\n계란')
  g.go('tap', 0)
  g.go('tap', 100)
  g.go('exit', 200)
  assert.deepEqual(g.done(), [])
  g.go('tap', 2000)
  g.go('exit', 3000)
  assert.deepEqual(g.done(), ['우유'])
})
test('긴 글과 빈 목록', () => {
  const v = glassesView(currentList(saveList(EMPTY, null, '이름'.repeat(40), '아주 긴 물건 이름 '.repeat(20))), null)
  assert.ok(v.body.split('\n').length <= 2 && v.body.endsWith('…'))
  assert.ok(v.status.endsWith('…'))
  assert.match(glassesView(null, null).body, /담으세요/)
})

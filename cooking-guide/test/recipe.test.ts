// 레시피는 모두 시험하려고 직접 쓴 글이다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rangeText } from '../src/duration.ts'
import { parseRecipe } from '../src/recipe.ts'

const steps = (raw: string) => parseRecipe(raw).steps.map((s) => s.text)

test('재료와 만드는 법 제목이 있는 글', () => {
  const r = parseRecipe('감자조림\n조리시간 30분\n2인분\n\n[재료]\n- 감자 2개\n• 물 1½컵\n\n[양념]\n간장 2큰술\n\n[만드는 법]\n1. 감자를 깍둑썰기한다.\n2. 중불에서 10~15분 조린다.\n   국물이 자작해지면 끈다.\n\n팁\n설탕은 나중에 넣는다')
  assert.equal(r.title, '감자조림')
  assert.deepEqual(r.ingredients, ['감자 2개', '물 1 1/2컵', '[양념]', '간장 2큰술'])
  assert.deepEqual(r.steps.map((s) => [s.text, s.timers.map(rangeText)]), [
    ['감자를 깍둑썰기한다.', []], ['중불에서 10~15분 조린다.\n국물이 자작해지면 끈다.', ['10분~15분']],
  ])
  assert.deepEqual(r.skipped, ['조리시간 30분', '2인분', '설탕은 나중에 넣는다'])
})

test('여러 가지 번호와 제목 모양', () => {
  const want = ['물을 끓인다', '면을 4분 삶는다']
  for (const raw of [
    '1. 물을 끓인다\n2. 면을 4분 삶는다', '1) 물을 끓인다\n2) 면을 4분 삶는다', '①물을 끓인다\n② 면을 4분 삶는다', '❶ 물을 끓인다\n❷ 면을 4분 삶는다',
    'STEP 1\n물을 끓인다\nSTEP 2\n면을 4분 삶는다', 'Step1. 물을 끓인다\nStep2. 면을 4분 삶는다', '1단계: 물을 끓인다\n2단계: 면을 4분 삶는다', '1\n물을 끓인다\n2\n면을 4분 삶는다',
    '(1) 물을 끓인다\n(2) 면을 4분 삶는다', '## 만드는 법\n1. **물을 끓인다**\n2. 면을 4분 삶는다', '■ 조리 순서\n- 물을 끓인다\n- 면을 4분 삶는다', '【만드는 방법】\r\n물을 끓인다\r\n\r\n면을 4분 삶는다',
    '국수\n물을 끓인다\n면을 4분 삶는다', '재료: 면 1인분, 물 1L\n1. 물을 끓인다\n2. 면을 4분 삶는다', '재료\n면\n1. 물을 끓인다\n2. 면을 4분 삶는다',
    '재료\n1. 면\n2. 물\n만드는 법\n1. 물을 끓인다\n2. 면을 4분 삶는다',
  ]) assert.deepEqual(steps(raw), want, raw)
})

test('분량으로 시작하는 줄을 번호로 읽지 않는다', () => {
  const r = parseRecipe('재료\n1.5컵 물\n2 1/2큰술 간장\n10g 소금\n만드는 법\n1. 2컵의 물을 붓는다')
  assert.deepEqual(r.ingredients, ['1.5컵 물', '2 1/2큰술 간장', '10g 소금'])
  assert.deepEqual(r.steps.map((s) => s.text), ['2컵의 물을 붓는다'])
})

test('단계 글에 나온 양념은 재료로 옮기지 않는다', () => {
  assert.deepEqual(steps('만드는 법\n1. 아래를 섞는다\n양념\n간장 1큰술\n2. 붓는다'), ['아래를 섞는다\n양념\n간장 1큰술', '붓는다'])
})

test('빈 글이나 재료만 있는 글에는 단계가 없다', () => {
  for (const raw of ['', ' \n\n', '재료\n감자 2개']) assert.deepEqual(steps(raw), [])
})

test('이모지가 붙은 제목과 번호', () => {
  const r = parseRecipe('🍲 된장국\n🥕 재료\n✔️ 두부 1모\n🍳 만드는 법\n1️⃣ 물을 끓인다\n2️⃣ 된장을 푼다\n🔟 담는다')
  assert.deepEqual([r.title, r.ingredients, r.steps.map((s) => s.text), r.skipped], ['된장국', ['두부 1모'], ['물을 끓인다', '된장을 푼다', '담는다'], []])
  assert.deepEqual(steps('재료\n두부\n1️⃣ 물을 끓인다\n2️⃣ 된장을 푼다'), ['물을 끓인다', '된장을 푼다'])
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Block, convert, parseHeading } from '../src/convert.ts'
import { block, h, p, row, text } from './blocks.ts'

const run = (...blocks: Block[]) => convert('가상 강의', blocks)
const warned = (r: ReturnType<typeof run>, pattern: RegExp) =>
  assert.ok(r.warnings.some((w) => pattern.test(w)), `경고 없음: ${pattern}\n${r.warnings.join('\n')}`)

test('제목 끝의 시간을 읽는다', () => {
  const cases: [string, string, number][] = [
    ['도입 (10분)', '도입', 10],
    ['도입 10분', '도입', 10],
    ['도입（10분）', '도입', 10],
    ['도입 [10 분]', '도입', 10],
    ['도입 - 10분', '도입', 10],
    ['도입: 10분', '도입', 10],
    ['실습 1시간 30분', '실습', 90],
    ['실습 (1시간30분)', '실습', 90],
    ['실습 2시간', '실습', 120],
    ['실습 1.5시간', '실습', 90],
    ['Part 1 - 10분', 'Part 1', 10],
    ['Part 1: 10분', 'Part 1', 10],
    ['1교시 50분', '1교시', 50],
    ['마무리 600분', '마무리', 600],
    ['10분', '10분', 10],
  ]
  for (const [raw, name, minutes] of cases) {
    assert.deepEqual(parseHeading(raw), { name, minutes, unclear: false }, raw)
  }
})

test('시간인지 확실하지 않으면 추측하지 않는다', () => {
  for (const raw of [
    '도입 10~15분', '도입 10-15분', '도입 10분~15분', '도입 10분 - 15분', '오후 3시 30분', '10분 만에 끝내기',
    '도입 0분', '실습 601분', '실습 1.5분', '실습 1,200분', '시작 10:30분', '실습 1시간 반', '도입 (약 10분)',
  ]) {
    assert.deepEqual(parseHeading(raw), { name: raw, minutes: null, unclear: true }, raw)
  }
  assert.deepEqual(parseHeading('도입'), { name: '도입', minutes: null, unclear: false })
  assert.deepEqual(parseHeading('자주 하는 질문 5개'), { name: '자주 하는 질문 5개', minutes: null, unclear: false })
})

test('제목은 구간, 본문은 대본이 된다', () => {
  const r = run(h(2, '도입 (10분)'), p('안녕하세요.'), p('시작하겠습니다.'), h(2, '실습 1시간 30분'), p('따라 해 보세요.'))
  assert.deepEqual(r, {
    title: '가상 강의',
    sections: [
      { name: '도입', minutes: 10, script: '안녕하세요.\n시작하겠습니다.' },
      { name: '실습', minutes: 90, script: '따라 해 보세요.' },
    ],
    warnings: [],
  })
})

test('시간이 없거나 불분명하면 null과 경고를 준다', () => {
  const r = run(h(1, '도입'), p('가'), h(1, '실습 10~15분'), p('나'))
  assert.deepEqual(r.sections.map((s) => s.minutes), [null, null])
  warned(r, /'도입'.*시간이 없습니다/)
  warned(r, /'실습 10~15분'.*시간을 정확히 읽지 못했습니다/)
})

test('첫 제목 앞의 본문은 첫 구간에 붙이고 알린다', () => {
  const r = run(p('준비물: 노트북'), h(1, '도입 10분'), p('안녕하세요.'))
  assert.equal(r.sections[0].script, '준비물: 노트북\n안녕하세요.')
  warned(r, /앞에 있던 글.*'도입'/)
})

test('시간이 적힌 가장 큰 제목이 구간이고, 하위 제목의 시간은 더하지 않는다', () => {
  const r = run(h(1, '1부 (30분)'), h(2, '설명 (10분)'), p('가'), h(2, '시연'), h(1, '2부 (20분)'), p('나'))
  assert.deepEqual(r.sections, [
    { name: '1부', minutes: 30, script: '설명 (10분)\n가\n시연' },
    { name: '2부', minutes: 20, script: '나' },
  ])
  warned(r, /'설명 \(10분\)'.*더하지 않았습니다/)
})

test('맨 위의 강의 제목이나 묶음 제목은 구간이 아니다', () => {
  const r = run(h(1, '강의 제목'), p('소개'), h(2, '도입 5분'), p('가'), h(1, '2부'), h(2, '실습 10분'), p('나'), h(1, '부록'), p('참고'))
  assert.deepEqual(r.sections, [
    { name: '도입', minutes: 5, script: '소개\n가' },
    { name: '실습', minutes: 10, script: '나\n참고' },
  ])
  warned(r, /'강의 제목'.*구간으로 만들지 않았습니다/)
  warned(r, /'2부'.*구간으로 만들지 않았습니다/)
  warned(r, /마지막.*'실습'/)
})

test('시간이 전혀 없으면 두 번 이상 나온 가장 큰 제목을 구간으로 쓴다', () => {
  const r = run(h(1, '강의 제목'), h(2, '도입'), p('가'), h(2, '마무리'), p('나'))
  assert.deepEqual(r.sections.map((s) => s.name), ['도입', '마무리'])
  assert.deepEqual(run(h(1, '하나'), h(2, '둘'), p('가')).sections.map((s) => s.name), ['하나'])
})

test('제목이 없으면 페이지 전체를 구간 하나로 만든다', () => {
  const r = run(p('본문뿐'))
  assert.deepEqual(r.sections, [{ name: '가상 강의', minutes: null, script: '본문뿐' }])
  warned(r, /제목이 없어/)
})

test('빈 페이지는 구간이 없다', () => {
  const r = run(p(''))
  assert.deepEqual(r.sections, [])
  warned(r, /내용이 없습니다/)
})

test('목록과 할 일은 글만, 번호 목록은 번호와 함께 넣는다', () => {
  const r = run(
    h(1, '도입 5분'),
    block('bulleted_list_item', '가', [block('bulleted_list_item', '가-1')]),
    block('to_do', '나'),
    block('numbered_list_item', '첫째'), block('numbered_list_item', '둘째', [block('numbered_list_item', '안쪽')]), block('numbered_list_item', '셋째'),
    p('사이'),
    block('numbered_list_item', '다시'),
  )
  assert.equal(r.sections[0].script, '가\n가-1\n나\n1. 첫째\n2. 둘째\n1. 안쪽\n3. 셋째\n사이\n1. 다시')
  assert.deepEqual(r.warnings, [])
})

test('토글, 인용, 콜아웃 안의 글을 넣는다', () => {
  const r = run(h(1, '도입 5분'), block('toggle', '질문', [p('답', [p('더 안쪽')])]), block('quote', '인용'), block('callout', '강조', [h(2, '안의 제목')]))
  assert.equal(r.sections[0].script, '질문\n답\n더 안쪽\n인용\n강조\n안의 제목')
})

test('접는 제목 안의 글은 그 구간에 넣는다', () => {
  const r = run(h(2, '도입 5분', [p('안쪽'), h(3, '작은 제목'), p('더')]), h(2, '실습 5분', [p('나')]))
  assert.deepEqual(r.sections.map((s) => s.script), ['안쪽\n작은 제목\n더', '나'])
})

test('단과 동기화 블록 안의 제목도 구간이 된다', () => {
  const col = (...c: Block[]) => block('column', '', c)
  const r = run(block('column_list', '', [col(h(1, '도입 5분'), p('가')), col(h(1, '실습 5분'))]), block('synced_block', '', [p('나')]))
  assert.deepEqual(r.sections.map((s) => [s.name, s.script]), [['도입', '가'], ['실습', '나']])
})

test('표는 한 행을 한 줄로 넣고 알린다', () => {
  const r = run(h(1, '도입 5분'), block('table', '', [row('이름', '역할'), row('', ''), row('민들레', '진행')]))
  assert.equal(r.sections[0].script, '이름, 역할\n민들레, 진행')
  warned(r, /'도입'.*표 1개/)
})

test('대본이 될 수 없는 블록은 종류와 개수를 구간별로 알린다', () => {
  const r = run(
    h(1, '도입 5분'), p('가'), block('image'), block('image'), block('code', 'print(1)'), block('equation'),
    { type: 'child_page', has_children: true, child_page: { title: '비밀 하위 페이지' }, children: [p('넣으면 안 됨')] },
    block('hologram', '새 블록'), block('divider'), block('table_of_contents'),
    h(1, '실습 5분'), p('나'), block('image'),
  )
  assert.equal(r.sections[0].script, '가')
  assert.deepEqual(r.warnings, [
    "'도입': 이미지 2개, 코드 1개, 수식 1개, 하위 페이지 1개, 알 수 없는 블록 1개는 대본에 넣지 않았습니다.",
    "'실습': 이미지 1개는 대본에 넣지 않았습니다.",
  ])
})

test('읽지 못한 동기화 블록을 알린다', () => {
  const r = run(h(1, '도입 5분'), p('가'), { ...block('synced_block'), unreadable: true })
  warned(r, /'도입'.*읽을 수 없는 동기화 블록 1개/)
})

test('본문이 없는 구간을 알린다', () => {
  const r = run(h(1, '휴식 10분'), p('  '), h(1, '실습 5분'), p('가'))
  assert.deepEqual(r.sections[0], { name: '휴식', minutes: 10, script: '' })
  warned(r, /'휴식'.*대본이 비어/)
})

test('빈 제목은 무시하고 여러 조각과 줄바꿈이 있는 제목은 한 줄로 합친다', () => {
  const split: Block = { type: 'heading_1', heading_1: { rich_text: [...text('도입\n'), ...text('(10'), ...text('분)')] } }
  const r = run(h(1, ''), split, p('가'))
  assert.deepEqual(r.sections, [{ name: '도입', minutes: 10, script: '가' }])
})

test('100개가 넘는 블록도 순서대로 모두 넣는다', () => {
  const r = run(h(1, '긴 구간 60분'), ...Array.from({ length: 250 }, (_, i) => p(`문장 ${i + 1}`)))
  const lines = r.sections[0].script.split('\n')
  assert.equal(lines.length, 250)
  assert.equal(lines[249], '문장 250')
})

test('접는 하위 제목 안의 글과 경고를 두 번 넣지 않는다', () => {
  const r = run(h(2, '도입 5분'), h(3, '작은 제목', [p('안쪽'), block('image')]), h(2, '실습 5분'), p('나'))
  assert.equal(r.sections[0].script, '작은 제목\n안쪽')
  assert.deepEqual(r.warnings, ["'도입': 이미지 1개는 대본에 넣지 않았습니다."])
})

test('강의 제목에 전체 시간을 적어도 아래 제목들을 구간으로 쓴다', () => {
  const r = run(h(1, '강의 제목 (60분)'), h(2, '도입 (10분)'), p('가'), h(2, '실습 (50분)'), p('나'))
  assert.deepEqual(r.sections.map((s) => [s.name, s.minutes]), [['도입', 10], ['실습', 50]])
  warned(r, /'강의 제목 \(60분\)'.*구간으로 만들지 않았습니다/)
})

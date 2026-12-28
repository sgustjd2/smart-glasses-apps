import assert from 'node:assert/strict'
import test from 'node:test'
import { allowedLink, allUrls, toApp, type Draft } from '../src/draft.ts'
import { pngSize, strip } from '../src/png.ts'

test('올린 글에서는 정해 둔 곳과 올린 사람의 GitHub만 누를 수 있다', () => {
  for (const url of ['https://nodejs.org/en', 'https://github.com/Maker/app']) assert.equal(allowedLink(url, 'maker'), true, url)
  for (const url of ['https://evil.example', 'https://nodejs.org.evil.example', 'https://a@nodejs.org', 'https://github.com/other/app', 'https://github.com/maker', 'https://github.com/maker/../other/app']) assert.equal(allowedLink(url, 'maker'), false, url)
})

const draft: Draft = {
  name: '이름', summary: '소개', category: '외출·모임', version: '1.0', source: 'https://github.com/maker/app', screen: { text: '글', crop: { x: 0, y: 0, w: 1, h: 1 } },
  real: false, checked: ['시뮬레이터'], unchecked: ['실제 안경'], caution: '', controls: [['누르기', '다음']], usage: ['https://a.example 보기'],
  installs: [{ kind: 'qr', needs: ['https://b.example'], steps: ['찍기'], url: 'https://maker.github.io/app/' }], troubles: [['문제', 'https://c.example']], privacy: ['https://d.example'],
}

test('관리자에게 글 속의 주소를 모두 보여 준다', () => {
  assert.deepEqual(allUrls(draft).toSorted(), ['https://a.example', 'https://b.example', 'https://c.example', 'https://d.example', 'https://github.com/maker/app', 'https://maker.github.io/app/'])
})

test('실제 안경 확인은 만든 사람의 말로 적는다', () => {
  assert.deepEqual(toApp('u1', 'maker', draft, false).unchecked, ['실제 안경'])
  const real = toApp('u1', 'maker', { ...draft, real: true, unchecked: [] }, false)
  assert.equal(real.status, '만든 사람이 실제 안경에서 확인')
  assert.ok(!real.unchecked.includes('실제 안경'))
})

test('PNG에서 필요 없는 조각을 뺀다', () => {
  const chunk = (type: string, data: string) => `\0\0\0${String.fromCharCode(data.length)}${type}${data}\0\0\0\0`
  const parts = [chunk('IHDR', '\0\0\0\x02\0\0\0\x03\x08\x06\0\0\0'), chunk('IDAT', 'x'), chunk('IEND', '')]
  const raw = '\x89PNG\r\n\x1a\n' + parts[0] + chunk('eXIf', 'place') + parts[1] + parts[2]
  assert.equal(pngSize(raw), null)
  assert.deepEqual(pngSize(strip(raw)), { width: 2, height: 3 })
})

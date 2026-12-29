import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { inflateRawSync } from 'node:zlib'
import { cleanDraft, fromFile, unfinished } from '../src/draft.ts'
import { zip } from '../starter-zip.ts'

const example = JSON.parse(readFileSync(new URL('../template/store.json', import.meta.url), 'utf8'))

test('템플릿의 store.json은 올리기 규칙을 통과하고, 저장소 이름을 고치기 전에는 막힌다', () => {
  const draft = cleanDraft(fromFile(example, 'Maker'), 'Maker')
  assert.equal(draft.source, 'https://github.com/maker/YOUR_REPO')
  assert.equal(draft.installs[0].kind, 'qr')
  assert.equal(unfinished(draft), 'source')
  const done = cleanDraft(fromFile(JSON.parse(JSON.stringify(example).replaceAll('YOUR_REPO', 'app')), 'Maker'), 'Maker')
  assert.equal(unfinished(done), undefined)
  assert.equal(unfinished({ ...done, privacy: ['확인 필요'] }), 'privacy')
})

test('모양이 틀린 store.json은 빈 칸이 되고, 실제 안경 확인은 받지 않는다', () => {
  for (const value of [null, 3, [], { installs: [null, { kind: 'x' }], controls: 'a', real: true }]) {
    const draft = fromFile(value, 'maker')
    assert.deepEqual([draft.installs, draft.controls, draft.real], [[], [], false])
  }
})

test('압축 파일에 넣은 내용이 그대로 나온다', () => {
  const data = Buffer.from('안녕 안경\n'.repeat(20))
  const file = zip([['a/가.txt', data]])
  const nameLength = file.readUInt16LE(26)
  assert.equal(file.subarray(30, 30 + nameLength).toString(), 'a/가.txt')
  assert.deepEqual(inflateRawSync(file.subarray(30 + nameLength, 30 + nameLength + file.readUInt32LE(18))), data)
  assert.equal(file.readUInt16LE(file.length - 12), 1)
})

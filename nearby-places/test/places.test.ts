import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { type Data, distanceText, nearest, relative } from '../src/places.ts'
import { glassesView } from '../src/view.ts'

const at = { latitude: 37.5665, longitude: 126.978 }
const data: Data = { date: '2026-12-28', places: [[0, 37.5683, 126.978, '먼 곳'], [0, 37.5665, 126.979, '동쪽 곳'], [1, 37.566, 126.978, '', 1], [0, 37.7, 126.978, '아주 먼 곳']] }

test('거리와 방향', () => {
  assert.equal(relative(at, 37.5675, 126.978).direction, '북')
  assert.equal(relative(at, 37.5665, 126.977).direction, '서')
  assert.equal(relative(at, 37.5655, 126.977).direction, '남서')
  assert.ok(Math.abs(relative(at, 37.5675, 126.978).meters - 111) < 1)
  assert.deepEqual([distanceText(3), distanceText(87), distanceText(1240)], ['10m', '90m', '1.2km'])
})

test('가까운 순서, 2km 밖은 뺀다', () => {
  assert.deepEqual(nearest(data, 0, at, 3).map((p) => p.name), ['동쪽 곳', '먼 곳'])
})

test('안경 글: 이름 없는 화장실, 빈 결과, 위치 없음, 예전 위치', () => {
  const base = { kind: 0, data, at, locating: false, error: '', age: 0 }
  assert.equal(glassesView(base).body.split('\n')[0], '동 90m · 동쪽 곳')
  assert.equal(glassesView({ ...base, kind: 1 }).body, '남 60m · (손님용) 공중화장실')
  assert.match(glassesView({ ...base, kind: 3 }).body, /지도에 등록된/)
  assert.equal(glassesView({ ...base, at: null }).body, '위치를 받지 못했습니다')
  assert.ok(glassesView({ ...base, error: '위치를 받지 못했습니다' }).hintBright)
  const old = glassesView({ ...base, age: 60_000 })
  assert.equal(old.hint, '편의점 · 예전 위치 · 누르면 다시')
  assert.ok(old.hintBright)
  assert.ok(!glassesView({ ...base, age: 59_000 }).hintBright)
})

test('담아 둔 자료의 모양', () => {
  const real: Data = JSON.parse(readFileSync(new URL('../public/places.json', import.meta.url), 'utf8'))
  assert.ok(real.places.length > 30_000)
  assert.ok(real.places.every(([k, lat, lon, name]) => k >= 0 && k < 4 && lat > 32 && lat < 39 && lon > 124 && lon < 132 && typeof name === 'string'))
})

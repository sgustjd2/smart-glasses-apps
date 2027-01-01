import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { APPS } from '../src/apps.ts'
import { https, splitLinks } from '../src/https.ts'
import { SCREENS } from '../src/screens.ts'
import { rank, scores, search, sortApps } from '../src/search.ts'

const image = (name: string) => existsSync(new URL(`../public/images/${name}.png`, import.meta.url))
const ids = (query: string, category = '') => search(APPS, query, category).map((app) => app.id)

test('앱 37개가 있고 id가 겹치지 않는다', () => {
  assert.equal(APPS.length, 37)
  assert.equal(new Set(APPS.map((app) => app.id)).size, 37)
})

test('앱마다 필요한 글과 그림이 있다', () => {
  for (const app of APPS) {
    for (const list of [app.checked, app.unchecked, app.controls, app.usage, app.installs, app.troubles, app.privacy]) assert.ok(list.length, app.id)
    for (const text of [app.name, app.summary, app.status, app.version, app.author]) assert.ok(text.trim(), app.id)
    for (const install of app.installs) assert.ok(install.note && install.needs.length && install.steps.length, app.id)
    assert.ok(app.unchecked.includes('실제 안경'), app.id)
    assert.ok(image(`${app.id}-glasses`), app.id)
    assert.equal(image(`${app.id}-phone`), app.phone !== '', app.id)
  }
})

test('버전이 받는 링크에 들어 있는 앱과 같다', () => {
  for (const app of APPS) {
    // 받을 파일이 없는 앱은 저장소의 버전과 비교한다.
    const tags = app.installs.map((install) => install.link?.url.split('/releases/tag/')[1]).filter((tag) => tag !== undefined)
    for (const tag of tags.length ? tags : ['HEAD']) {
      const json = execFileSync('git', ['show', `${tag}:${app.id}/package.json`], { encoding: 'utf8' })
      assert.equal(app.version, JSON.parse(json).version, `${app.id} ${tag}`)
    }
  }
})

test('QR은 실제로 올려 둔 강의 타이머에만 있다', () => {
  const withQr = APPS.filter((app) => app.installs.some((install) => install.kind === 'qr' || install.qr))
  assert.deepEqual(withQr.map((app) => app.id), ['lecture-timer'])
})

test('이름과 사용법에서 찾고 띄어쓰기는 무시한다', () => {
  assert.deepEqual(ids('강의타이머'), ['lecture-timer'])
  assert.ok(ids('레시피').includes('cooking-guide'))
  assert.ok(ids('일본어 단어').includes('daily-words'))
  assert.deepEqual(ids('없는앱이름'), [])
  assert.equal(ids('  ').length, 37)
})

test('분류와 검색을 함께 쓴다', () => {
  assert.equal(ids('', '여행·외국어').length, 3)
  assert.deepEqual(ids('버스', '여행·외국어'), [])
  assert.deepEqual(ids('버스', '교통·날씨'), ['commute', 'bus-arrival'])
  assert.deepEqual(ids('노트북 필요'), ['lecture-feedback', 'slide-remote'])
})

test('안경 화면 글과 자를 자리가 앱마다 있다', () => {
  assert.deepEqual(Object.keys(SCREENS).sort(), APPS.map((app) => app.id).sort())
  for (const [id, { text, crop: { x, y, w, h } }] of Object.entries(SCREENS)) {
    assert.ok(text.trim(), id)
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 576 && y + h <= 288, id)
  }
})

test('https 주소만 연다', () => {
  for (const url of [undefined, '', '아무 글', 'http://example.com', 'javascript:alert(1)', 'data:text/html,x']) assert.equal(https(url), undefined)
  for (const app of APPS) for (const url of [app.source, ...app.installs.flatMap((install) => [install.link?.url, install.qr])]) if (url) assert.ok(https(url), url)
})

test('글 속의 https 주소만 링크로 나눈다', () => {
  assert.deepEqual(splitLinks('Ollama (https://ollama.com)와 모델'), ['Ollama (', 'https://ollama.com', ')와 모델'])
  assert.deepEqual(splitLinks('https://a.b/c 에서. javascript:alert(1)'), ['', 'https://a.b/c', ' 에서. javascript:alert(1)'])
  for (const app of APPS) for (const install of app.installs) for (const text of [...install.needs, ...install.steps]) splitLinks(text).forEach((part, i) => i % 2 && assert.ok(https(part), part))
})

test('많은 순서로 놓고, 같으면 같은 순위, 0이면 순위가 없다', () => {
  const counts = { checklist: { downloads: 2, favorites: 0 }, 'bus-arrival': { downloads: 5, favorites: 1 }, 'trip-plan': { downloads: 2, favorites: 0 } }
  const find = (id: string) => APPS.find((app) => app.id === id)!
  assert.deepEqual(sortApps(APPS, counts, 'downloads').slice(0, 4).map((app) => app.id), ['bus-arrival', 'trip-plan', 'checklist', 'lecture-timer'])
  assert.deepEqual(['bus-arrival', 'trip-plan', 'checklist', 'lecture-timer'].map((id) => rank(APPS, counts, 'downloads', find(id))), [1, 2, 2, undefined])
  assert.equal(rank(APPS, counts, 'favorites', find('checklist')), undefined)
  assert.deepEqual(sortApps(APPS, counts, ''), APPS)
})

test('평점 순은 평균 별점으로 놓고, 리뷰가 없으면 순위가 없다', () => {
  const counts = scores({ counts: { checklist: { downloads: 9, favorites: 0 } }, stars: { 'bus-arrival': { n: 1, average: 5 }, checklist: { n: 3, average: 3.5 } } })
  assert.deepEqual(sortApps(APPS, counts, 'rating').slice(0, 2).map((app) => app.id), ['bus-arrival', 'checklist'])
  assert.equal(counts.checklist.downloads, 9)
  assert.equal(rank(APPS, counts, 'rating', APPS.find((app) => app.id === 'trip-plan')!), undefined)
})

test('처음부터 있던 앱에는 모두 업데이트 날짜가 있고, 최근 순으로 놓는다', () => {
  assert.deepEqual(APPS.filter((app) => !app.updated).map((app) => app.id), [])
  const sorted = sortApps(APPS, {}, 'updated')
  assert.ok(sorted.every((app, i) => !i || sorted[i - 1].updated! >= app.updated!))
  assert.equal(rank(APPS, {}, 'updated', APPS[0]), undefined)
})

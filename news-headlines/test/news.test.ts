import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { demoNews } from '../local/demo.ts'
import { createFeed, parseFeed } from '../local/feed.ts'
import { createApp } from '../local/server.ts'
import { toLayout } from '../src/glasses.ts'
import { ago, glassesView, move, wrap } from '../src/news.ts'

const NOW = new Date(2026, 11, 29, 14, 0).getTime()
const item = (title: string, extra = '') => `<item><title>${title}</title><guid isPermaLink="false">g-${title.length}</guid><pubDate>Tue, 29 Dec 2026 04:24:00 GMT</pubDate><description>&lt;a&gt;</description>${extra}</item>`

test('피드에서 제목, 언론사, 시각을 읽고 10건까지만', () => {
  const [first] = parseFeed(`<rss>${item('A &amp; B &quot;둘&quot; - 예시 &#39;신문&#x27;', '<source url="https://a.example">예시 &#39;신문&#x27;</source>')}</rss>`)
  assert.deepEqual([first.title, first.press, first.at], ['A & B "둘"', "예시 '신문'", Date.parse('2026-12-29T04:24:00Z')])
  assert.equal(parseFeed(item('<![CDATA[묶인 제목]]>'))[0].title, '묶인 제목')
  assert.equal(parseFeed(Array.from({ length: 15 }, (_, i) => item('가'.repeat(i + 1))).join('')).length, 10)
  assert.deepEqual(parseFeed('<html></html>'), [])
})
test('1분에 한 번만 받고, 못 받으면 이전 것을 알린다', async () => {
  let time = NOW
  let asked = 0
  let fail = false
  const feed = createFeed(async () => { asked++; if (fail) throw new Error('끊김'); return item('제목') }, () => time)
  await feed(); await feed()
  assert.equal(asked, 1)
  fail = true
  time += 2 * 60_000
  const old = await feed()
  assert.deepEqual([old.old, old.items.length, old.at], [true, 1, NOW])
})
test('안경: 긴 제목은 세 줄까지, 밀면 돌아가며 넘긴다', () => {
  const news = demoNews(NOW)
  const view = glassesView(news, null, NOW, '')
  assert.equal(view.status, '뉴스 · 14:00 기준')
  assert.equal(view.dots, '● ○ ○')
  assert.equal(view.from, '가상일보 · 20분 전')
  assert.equal(move(news.items, null, -1), 'demo3')
  assert.equal(move(news.items, 'demo3', 1), 'demo1')
  assert.equal(move(news.items, '사라진 것', 0), 'demo1')
  const long = wrap('아주 긴 제목 '.repeat(40), 3)
  assert.equal(long.length, 3)
  assert.ok(long[2].endsWith('…'))
  const { boxes } = toLayout(view)
  assert.ok(boxes.every((b) => b.y + b.h <= 288 && !b.text.includes('?')))
  assert.match(glassesView({ at: NOW, old: false, items: [] }, null, NOW, '').title, /받지 못했습니다/)
  assert.equal(glassesView(news, null, NOW, 'offline').status, '연결 안 됨 · 14:00 기준')
  assert.deepEqual([ago(NOW, NOW), ago(NOW - 3 * 3600_000, NOW), ago(NOW - 2 * 86_400_000, NOW)], ['방금', '3시간 전', '2일 전'])
})
test('다른 웹사이트는 읽을 수 없다', async () => {
  const server = createApp(() => demoNews(NOW))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal((await fetch(`${base}/api/news`)).status, 200)
  assert.equal((await fetch(`${base}/api/news`, { headers: { origin: 'https://evil.example' } })).status, 403)
  server.close()
})

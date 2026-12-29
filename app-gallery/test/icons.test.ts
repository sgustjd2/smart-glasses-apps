import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

test('앱 아이콘으로 쓰는 SVG가 모두 있다', () => {
  const source = readFileSync(new URL('../src/icons.ts', import.meta.url), 'utf8')
  const table = source.slice(source.indexOf('const BY_ID'), source.indexOf('\n}', source.indexOf('const BY_ID')))
  const names = [...table.matchAll(/: '([a-z0-9-]+)',/g)].map((found) => found[1])
  assert.ok(names.length > 20)
  for (const name of [...names, 'glasses']) assert.ok(existsSync(new URL(`../public/images/icons/${name}.svg`, import.meta.url)), name)
})

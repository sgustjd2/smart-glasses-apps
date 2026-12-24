import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLOSE, makeToken } from '../shared/protocol.ts'
import { host, openRoom, sleep, startServer, student } from './wrangler.ts'

test('정한 시간이 지나면 아무도 닫지 않아도 저절로 닫힌다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lecture-feedback-'))
  const server = await startServer(5232, dir, 3000)
  try {
    const room = await openRoom(server.url)
    const h = await host(server.url, room).until((c) => c.get('questions'))
    const s = await student(server.url, room.code, makeToken()).until((c) => c.get('me'))
    while (Date.now() < room.expiresAt + 3000 && !(h.closeCode && s.closeCode)) await sleep(20)
    assert.deepEqual([h.closeCode, s.closeCode], [CLOSE.CLOSED, CLOSE.CLOSED])
    assert.ok(Date.now() >= room.expiresAt)
    await host(server.url, room).until((c) => c.closeCode === CLOSE.NO_ROOM)
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

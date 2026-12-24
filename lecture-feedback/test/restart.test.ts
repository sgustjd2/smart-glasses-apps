import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLOSE, makeToken } from '../shared/protocol.ts'
import { host, openRoom, sleep, startServer, student } from './wrangler.ts'

test('서버를 껐다 켜도 방이 이어지고, 비밀값과 질문이 로그에 남지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lecture-feedback-'))
  const secret = 'question-kept-after-restart'
  let server = await startServer(5234, dir, 10_000)
  try {
    const room = await openRoom(server.url)
    const a = await student(server.url, room.code, makeToken()).until((c) => c.get('me'))
    a.send({ type: 'ask', key: 'k', text: secret })
    await a.until((c) => c.get('asked'))
    await sleep(300)
    const stored = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath, f.name)).toString('latin1'))
    assert.ok(stored.some((f) => f.includes(secret)), '저장 파일을 제대로 보고 있는지 확인')
    assert.ok(!stored.some((f) => f.includes(room.hostKey)), '강사 비밀값은 저장하지 않는다')
    await server.stop()
    assert.ok(!server.log().includes(secret) && !server.log().includes(room.hostKey))
    server = await startServer(5234, dir, 10_000)
    const h = await host(server.url, room).until((c) => c.get('questions')?.questions[0]?.text === secret, '복원')
    while (Date.now() < room.expiresAt + 4000 && !h.closeCode) await sleep(20)
    assert.equal(h.closeCode, CLOSE.CLOSED, '껐다 켠 뒤에도 만료된다')
  } finally {
    await server.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

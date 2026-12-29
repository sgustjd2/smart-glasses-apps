import test from 'node:test'
import assert from 'node:assert/strict'
import { createScene, type Layout } from '../src/scene.ts'

/** 안경 대신 받은 것을 적어 둔다. delay만큼 늦게, fail이면 그림을 거절한다 */
function fake({ delay = 0, fail = false } = {}) {
  const log: string[] = []
  const bridge = {
    createStartUpPageContainer: async () => 0,
    rebuildPageContainer: async (page: any) => { log.push(`page ${page.textObject[0].content}`); return true },
    textContainerUpgrade: async (x: any) => { log.push(`text ${x.content}`); return true },
    updateImageRawData: async (x: any) => {
      await new Promise((done) => setTimeout(done, delay))
      log.push(`pic ${new TextDecoder().decode(new Uint8Array(x.imageData))}`)
      return fail ? 'imageException' : 'success'
    },
  }
  return { log, bridge: bridge as any }
}

type V = { station: string; n: string }
const toLayout = (v: V, noPics: boolean): Layout => (noPics
  ? { key: 'text', boxes: [{ x: 0, y: 0, w: 100, h: 35, text: `${v.station} ${v.n}분` }] }
  : { key: v.station, boxes: [{ x: 0, y: 0, w: 100, h: 35, text: v.station }], pics: [{ x: 0, y: 40, w: 100, h: 50, ops: [['text', `${v.station}${v.n}`, 0, 0, 20]] }] })
const render = async (pic: any) => new TextEncoder().encode(pic.ops[0][1])
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

test('그림이 늦는 동안 역을 바꾸면 페이지를 새로 만들고 새 그림이 마지막에 온다', async () => {
  const { log, bridge } = fake({ delay: 20 })
  const scene = await createScene(bridge, { station: '서울', n: '2' }, toLayout, render)
  await wait(5)
  scene.show({ station: '시청', n: '7' })
  await wait(80)
  assert.deepEqual(log, ['pic 서울2', 'page 시청', 'pic 시청7'])
})

test('그림이 두 번 실패하면 글만 있는 화면으로 바꾼다', async () => {
  const { log, bridge } = fake({ fail: true })
  const scene = await createScene(bridge, { station: '서울', n: '2' }, toLayout, render)
  await wait(20)
  scene.show({ station: '서울', n: '1' })
  await wait(1100)
  scene.show({ station: '서울', n: '1' })
  await wait(20)
  assert.equal(log.at(-1), 'page 서울 1분')
  scene.show({ station: '서울', n: '곧' })
  await wait(20)
  assert.equal(log.at(-1), 'text 서울 곧분')
})

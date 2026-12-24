import test from 'node:test'
import assert from 'node:assert/strict'
import { createSpeaker } from '../src/speaker.ts'

class FakeUtterance {
  lang = ''; rate = 1; voice = null
  onstart?: () => void; onend?: () => void; onerror?: (e: { error: string }) => void
  text: string
  constructor(text: string) { this.text = text }
}
Object.assign(globalThis, { SpeechSynthesisUtterance: FakeUtterance })

function fakeSynth(langs: string[]) {
  const spoken: FakeUtterance[] = []
  return {
    spoken, cancels: 0, speaking: false, pending: false,
    getVoices: () => langs.map((lang) => ({ lang })),
    speak(u: FakeUtterance) { spoken.push(u) },
    cancel() { this.cancels++ },
  }
}
const make = (synth: ReturnType<typeof fakeSynth>) => createSpeaker(synth as never)

test('시작 신호를 받으면 알리고, 다 읽으면 끝났다고 한다', async () => {
  const synth = fakeSynth(['en-US', 'ja-JP'])
  let starts = 0
  const done = make(synth).speak('水', 'ja', 0.8, () => { starts++ })
  assert.equal(starts, 0)
  assert.deepEqual([synth.spoken[0].lang, synth.spoken[0].rate], ['ja-JP', 0.8])
  synth.spoken[0].onstart!()
  assert.equal(starts, 1)
  synth.spoken[0].onend!()
  assert.equal(await done, 'done')
})

test('폰이 아무 신호 없이 막으면 소리 시험을 안 한 것으로 알리고, 늦게 소리가 나지 않게 취소한다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const synth = fakeSynth(['ja-JP'])
  const done = make(synth).speak('水', 'ja', 1)
  t.mock.timers.tick(1500)
  assert.equal(await done, 'untested')
  assert.equal(synth.cancels, 1)
})

test('시작했으면 오래 읽어도 막힌 것으로 보지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const synth = fakeSynth(['ja-JP'])
  const done = make(synth).speak('水', 'ja', 1)
  synth.spoken[0].onstart!()
  t.mock.timers.tick(60_000)
  synth.spoken[0].onend!()
  assert.equal(await done, 'done')
})

test('그 언어의 음성이 없으면 다른 언어 음성으로 읽지 않는다. 목록이 비어 있으면 읽어 본다', async () => {
  const synth = fakeSynth(['ko-KR'])
  assert.equal(await make(synth).speak('水', 'ja', 1), 'noVoice')
  assert.equal(synth.spoken.length, 0)
  const empty = fakeSynth([])
  void make(empty).speak('水', 'ja', 1)
  assert.equal(empty.spoken.length, 1)
})

test('음성 기능이 없는 곳에서는 실패로 알린다', async () => {
  assert.equal(await createSpeaker(undefined).speak('水', 'ja', 1), 'failed')
})

test('새로 읽거나 멈추면 앞의 읽기는 오류가 아니라 중단으로 끝난다', async () => {
  const synth = fakeSynth(['ja-JP'])
  // 취소하면 그 자리에서 오류 신호를 보내는 WebKit 버전이 있다
  synth.cancel = () => { synth.spoken.at(-1)?.onerror?.({ error: 'canceled' }) }
  const speaker = make(synth)
  const first = speaker.speak('一', 'ja', 1)
  synth.speaking = true
  const second = speaker.speak('二', 'ja', 1)
  assert.equal(await first, 'stopped')
  speaker.stop()
  assert.equal(await second, 'stopped')
})

test('한 번이라도 소리가 난 뒤에 막히면 소리 시험을 안 했다고 하지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const synth = fakeSynth(['ja-JP'])
  const speaker = make(synth)
  const first = speaker.speak('一', 'ja', 1)
  synth.spoken[0].onstart!()
  synth.spoken[0].onend!()
  assert.equal(await first, 'done')
  const second = speaker.speak('二', 'ja', 1)
  t.mock.timers.tick(1500)
  assert.equal(await second, 'blocked')
})

test('시작 신호 없이 끝나면 다 읽었다고 하지 않는다', async () => {
  const synth = fakeSynth(['ja-JP'])
  const done = make(synth).speak('水', 'ja', 1)
  synth.spoken[0].onend!()
  assert.equal(await done, 'failed')
})

test('오류 신호를 이유로 바꾼다', async () => {
  for (const [error, result] of [
    ['not-allowed', 'untested'], ['language-unavailable', 'noVoice'], ['voice-unavailable', 'noVoice'], ['audio-busy', 'failed'], ['interrupted', 'failed'],
  ]) {
    const synth = fakeSynth(['ja-JP'])
    const done = make(synth).speak('水', 'ja', 1)
    synth.spoken[0].onerror!({ error })
    assert.equal(await done, result, error)
  }
})

test('멈춘 뒤 늦게 온 시작 신호는 알리지 않는다', async () => {
  const synth = fakeSynth(['ja-JP'])
  const speaker = make(synth)
  let starts = 0
  const done = speaker.speak('水', 'ja', 1, () => { starts++ })
  speaker.stop()
  synth.spoken[0].onstart!()
  assert.equal(await done, 'stopped')
  assert.equal(starts, 0)
})

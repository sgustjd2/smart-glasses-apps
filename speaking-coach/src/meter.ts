// 마이크 소리에서 음절 수와 말한 시간을 잰다. 말의 내용은 알아내지 않는다.
// 소리 크기가 음절마다 한 번씩 오르내리는 것을 센다. 절대값은 목소리마다 다르므로 같은 사람끼리만 비교한다.
import { SAMPLE_RATE } from './device.ts'

/** 소리 1초마다 하나. quiet은 그 1초 안에서 가장 길게 이어진 조용함(초)이고, 앞에서 이어진 시간도 넣는다 */
export type Tick = { syllables: number; speech: number; quiet: number }

const HOP = SAMPLE_RATE / 100 // 10ms
const SMOOTH = 5
/** 이만큼(dB) 내려갔다 올라오면 다른 음절이다 */
const DIP = 1.5
/** 최근 이만큼의 프레임으로 배경 소음과 말소리 크기를 정한다 */
const HISTORY = 1000
const ABOVE_NOISE = 6
const BELOW_VOICE = 25
const FAINTEST = -65
/** 음절 사이의 짧은 틈(프레임)은 말하는 시간에 넣는다 */
const BRIDGE = 30

// 300~2000Hz만 남긴다. 안경 마이크의 높은 소리가 잘려도 결과가 비슷하다.
const HIGH_PASS = Math.exp((-2 * Math.PI * 300) / SAMPLE_RATE)
const LOW_PASS = 1 - Math.exp((-2 * Math.PI * 2000) / SAMPLE_RATE)

export function createMeter() {
  let before = 0
  let high = 0
  let low1 = 0
  let low2 = 0
  let energy = 0
  let filled = 0
  const recent: number[] = []
  let block: number[] = []
  let history: number[] = []
  let rising = true
  let turn = -Infinity // 오르는 중이면 가장 큰 값, 내려가는 중이면 가장 작은 값
  let sinceVoice = Infinity

  function measure(): Tick {
    history = history.concat(block).slice(-HISTORY)
    const sorted = [...history].sort((a, b) => a - b)
    const noise = sorted[Math.floor(sorted.length * 0.1)]
    const voice = sorted[Math.floor(sorted.length * 0.95)]
    const line = Math.max(noise + ABOVE_NOISE, voice - BELOW_VOICE, FAINTEST)
    let syllables = 0
    let frames = 0
    let quiet = 0
    for (const v of block) {
      sinceVoice = v > line ? 0 : sinceVoice + 1
      quiet = Math.max(quiet, sinceVoice)
      if (sinceVoice <= BRIDGE) frames++
      if (rising ? v > turn : v < turn) turn = v
      else if (rising && turn - v >= DIP) {
        if (turn > line) syllables++
        rising = false
        turn = v
      } else if (!rising && v - turn >= DIP) { rising = true; turn = v }
    }
    block = []
    return { syllables, speech: frames / 100, quiet: quiet / 100 }
  }

  return {
    /** 16비트 PCM을 넣고, 그사이 끝난 1초들의 결과를 받는다 */
    push(bytes: Uint8Array): Tick[] {
      const ticks: Tick[] = []
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      for (let i = 0; i + 1 < bytes.byteLength; i += 2) {
        const x = view.getInt16(i, true) / 32768
        high = HIGH_PASS * (high + x - before)
        before = x
        low1 += LOW_PASS * (high - low1)
        low2 += LOW_PASS * (low1 - low2)
        energy += low2 * low2
        if (++filled < HOP) continue
        recent.push(energy / HOP)
        if (recent.length > SMOOTH) recent.shift()
        block.push(10 * Math.log10(recent.reduce((a, b) => a + b, 0) / recent.length + 1e-10))
        energy = filled = 0
        if (block.length === 100) ticks.push(measure())
      }
      return ticks
    },
  }
}

// 녹음을 글로 받아 적는다. Apple 칩 맥의 mlx-whisper를 uv로 실행한다. 소리는 밖으로 보내지 않는다.
import { execFile } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

export type Line = { sec: number; text: string }
type Segment = { start: number; end: number; text: string; no_speech_prob: number; avg_logprob: number; compression_ratio: number }

const RATE = 16_000
/** 이보다 작은 소리만 있는 구간에는 말이 없다고 본다 */
const QUIET = 0.003

/** 0.1초씩 나눠 가장 컸던 소리의 크기(0~1). wav는 16비트 한 채널 */
export function loudest(wav: Buffer, from: number, to: number): number {
  const block = RATE / 10
  let max = 0
  const end = Math.min(44 + Math.ceil(to * RATE) * 2, wav.length)
  for (let at = 44 + Math.floor(from * RATE) * 2; at < end; at += block * 2) {
    let sum = 0
    let n = 0
    for (let i = at; i + 1 < Math.min(at + block * 2, end); i += 2, n++) sum += (wav.readInt16LE(i) / 32768) ** 2
    if (n) max = Math.max(max, Math.sqrt(sum / n))
  }
  return max
}

/** 조용한 곳에서 지어낸 말과 같은 말의 되풀이를 뺀다 */
export function readSegments(segments: Segment[], wav: Buffer): Line[] {
  return segments
    .filter((s) => s.text.trim() && !(s.no_speech_prob > 0.6 && s.avg_logprob < -0.4) && s.compression_ratio < 2.4 && loudest(wav, s.start, s.end) >= QUIET)
    .map((s) => ({ sec: s.start, text: s.text.trim() }))
    .filter((s, i, all) => s.text !== all[i - 1]?.text)
}

export async function transcribe(wav: string, dir: string): Promise<Line[]> {
  await promisify(execFile)('uvx', ['--from', 'mlx-whisper==0.4.3', 'mlx_whisper', wav, '--model', 'mlx-community/whisper-large-v3-turbo', '--language', 'ko',
    '--condition-on-previous-text', 'False', '--verbose', 'False', '--output-format', 'json', '--output-name', 'whisper', '--output-dir', dir], { maxBuffer: 1e8 })
  const out = join(dir, 'whisper.json')
  // 숫자가 아닌 NaN이 섞여 나올 때가 있다.
  const lines = readSegments(JSON.parse((await readFile(out, 'utf8')).replace(/\bNaN\b/g, '0')).segments, await readFile(wav))
  await rm(out)
  return lines
}

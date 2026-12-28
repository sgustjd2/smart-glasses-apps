// 소리를 글로 받아 적는다. Apple 칩 맥의 mlx-whisper를 uv로 한 번 띄워 두고 계속 쓴다.
// 소리는 파일로 남기지 않고 밖으로 보내지 않는다.
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Lang } from '../src/phrases.ts'

/** 이보다 작은 소리만 있으면 말이 없다고 본다. 조용한 곳에서 말을 지어내는 것을 막는다 */
const QUIET = 0.003

const SCRIPT = `
import base64, contextlib, json, sys
import numpy as np
import mlx_whisper

def transcribe(audio, language):
    with contextlib.redirect_stdout(sys.stderr):
        result = mlx_whisper.transcribe(audio, path_or_hf_repo='mlx-community/whisper-large-v3-turbo', language=language, condition_on_previous_text=False, temperature=0.0)
    return ''.join(s['text'] for s in result['segments'] if not (s['no_speech_prob'] > 0.6 and s['avg_logprob'] < -0.4) and s['compression_ratio'] < 2.4).strip()

transcribe(np.zeros(16000, np.float32), 'ko')
print(json.dumps({'ready': True}), flush=True)
for line in sys.stdin:
    try:
        request = json.loads(line)
        audio = np.frombuffer(base64.b64decode(request['pcm']), np.int16).astype(np.float32) / 32768
        print(json.dumps({'text': transcribe(audio, request['language'])}), flush=True)
    except Exception as error:
        print(json.dumps({'error': type(error).__name__}), flush=True)
`

/** 0.1초씩 나눠 가장 컸던 소리의 크기(0~1). pcm은 16kHz 16비트 한 채널 */
export function loudest(pcm: Buffer): number {
  let max = 0
  for (let at = 0; at < pcm.length; at += 3200) {
    let sum = 0
    let n = 0
    for (let i = at; i + 1 < Math.min(at + 3200, pcm.length); i += 2, n++) sum += (pcm.readInt16LE(i) / 32768) ** 2
    if (n) max = Math.max(max, Math.sqrt(sum / n))
  }
  return max
}

export function createSpeech() {
  let child: ChildProcessWithoutNullStreams | undefined
  let ready: Promise<void> | undefined
  const waiting: ((reply: { ready?: boolean; text?: string; error?: string } | null) => void)[] = []

  function start() {
    if (ready) return ready
    const proc = spawn('uv', ['run', '--quiet', '--no-project', '--with', 'mlx-whisper==0.4.3', 'python', '-c', SCRIPT])
    child = proc
    ready = new Promise((done, fail) => waiting.push((r) => (r?.ready ? done() : fail(new Error('음성 인식을 켜지 못했습니다')))))
    const stop = () => {
      if (child !== proc) return
      child = undefined
      ready = undefined
      for (const take of waiting.splice(0)) take(null)
    }
    proc.on('error', stop).on('exit', stop)
    proc.stdin.on('error', () => {})
    proc.stderr.resume()
    createInterface({ input: proc.stdout }).on('line', (line) => waiting.shift()?.(JSON.parse(line)))
    return ready
  }

  return {
    start,
    /** 말이 없으면 빈 글 */
    async transcribe(pcm: Buffer, language: Lang | 'ko'): Promise<string> {
      if (loudest(pcm) < QUIET) return ''
      await start()
      return new Promise((done, fail) => {
        waiting.push((r) => (typeof r?.text === 'string' ? done(r.text) : fail(new Error(`음성 인식 실패 ${r?.error ?? ''}`))))
        child!.stdin.write(`${JSON.stringify({ pcm: pcm.toString('base64'), language })}\n`)
      })
    },
  }
}

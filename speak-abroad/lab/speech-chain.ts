// 36문장을 macOS 합성 음성으로 만들어 받아 적기 → 옮기기를 이어서 잰다.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSpeech } from '../local/speech.ts'
import { askOllama, toForeign } from '../local/translate.ts'

const sentences: { ko: string }[] = JSON.parse(readFileSync(new URL('./sentences.json', import.meta.url), 'utf8'))
const dir = mkdtempSync(join(tmpdir(), 'talk-'))
const speech = createSpeech()
await speech.start()
for (const [i, { ko }] of sentences.entries()) {
  const file = join(dir, `${i}`)
  execFileSync('say', ['-v', 'Yuna', '-o', `${file}.aiff`, ko])
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${file}.aiff`, '-ar', '16000', '-ac', '1', '-f', 's16le', `${file}.pcm`])
  const heard = await speech.transcribe(readFileSync(`${file}.pcm`), 'ko')
  const { text, pron } = await toForeign(askOllama, heard, 'ja')
  console.log(`${i + 1}. ${ko}\n   ${heard}\n   ${text}\n   ${pron ?? '발음 모름'}`)
}
rmSync(dir, { recursive: true })
process.exit(0)

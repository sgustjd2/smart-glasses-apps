// 앱에 더 필요한 프로그램이 이 컴퓨터에 있는지 본다. 설치는 하지 않는다.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pickModel } from '../../daily-words/local/ollama.ts'
import type { Need } from './apps.ts'

const has = (bin: string, arg: string) => promisify(execFile)(bin, [arg], { timeout: 5000, windowsHide: true }).then(() => true, () => false)
async function ollama(): Promise<string> {
  try {
    const { models } = await (await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(3000) })).json()
    return pickModel(models ?? []) ? '' : 'Ollama에서 한국어를 잘하는 모델을 하나 받으세요.'
  } catch { return 'Ollama(ollama.com)를 설치하고 켜세요.' }
}
async function speech(): Promise<string> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return 'Apple 칩이 들어간 맥에서만 됩니다.'
  const missing = [[await has('uvx', '--version'), 'uv'], [await has('ffmpeg', '-version'), 'ffmpeg']].filter(([ok]) => !ok).map(([, name]) => name)
  return missing.length ? `${missing.join('와 ')}를 설치하세요.` : ''
}
/** 말을 글로만 바꾸는 앱. ffmpeg는 쓰지 않는다 */
async function whisper(): Promise<string> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return 'Apple 칩이 들어간 맥에서만 됩니다.'
  return await has('uv', '--version') ? '' : 'uv를 설치하세요.'
}
/** '내 말 통역'의 대화하기에 필요한 것. 저장 문장은 없어도 된다 */
async function talk(model: string): Promise<string> {
  const missing = process.platform !== 'darwin' || process.arch !== 'arm64' ? 'Apple 칩이 들어간 맥에서만 됩니다.'
    : !(await has('uv', '--version')) ? 'uv를 설치하세요.' : model
  return missing && `저장 문장은 그대로 쓸 수 있습니다. 대화하기: ${missing}`
}
/** 부족한 것. 다 있으면 빈 글 */
export async function checkNeeds(): Promise<Partial<Record<Need, string>>> {
  const [a, b] = await Promise.all([ollama(), speech()])
  return { ollama: a, speech: b, whisper: await whisper(), talk: await talk(a), mac: process.platform === 'darwin' ? '' : '맥에서만 됩니다.', claude: await has('claude', '--version') ? '' : 'Claude Code가 필요합니다.' }
}

// 이 컴퓨터의 Ollama에 묻는다. 밖으로 보내지 않는다.
import type { Ask } from './make.ts'

const OLLAMA = 'http://127.0.0.1:11434'
type Model = { name: string; remote_host?: string; remote_model?: string; capabilities?: string[] }
/** 이 컴퓨터에서 돌고 글을 쓰는 첫 모델. 클라우드 모델은 쓰지 않는다 */
export const pickModel = (models: Model[]) => models.find((m) => !m.remote_host && !m.remote_model && !/cloud$/.test(m.name) && (m.capabilities ? m.capabilities.includes('completion') : !/embed|bge/.test(m.name)))?.name

async function model(): Promise<string> {
  if (process.env.WORDS_MODEL) return process.env.WORDS_MODEL
  const { models } = await (await fetch(`${OLLAMA}/api/tags`)).json()
  const name = pickModel(models ?? [])
  if (!name) throw new Error('Ollama에 받아 둔 모델이 없습니다')
  return name
}

export const askOllama: Ask = async (system, user, format, temperature) => {
  const response = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST', signal: AbortSignal.timeout(3 * 60_000),
    body: JSON.stringify({ model: await model(), stream: false, think: false, keep_alive: '1m', options: { temperature, num_ctx: 8192 }, format, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  })
  const reply = await response.json()
  if (!response.ok) throw new Error(`Ollama: ${reply.error}`)
  return JSON.parse(reply.message.content)
}

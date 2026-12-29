// 내 맥의 서버와 주고받는다. message는 화면에 그대로 보여 준다.

/** 처음에는 음성 모델을 받느라 오래 걸린다 */
const HEAR_MS = 120_000

export async function warmSpeech(): Promise<void> {
  await fetch('./api/warm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000) })
}

export async function hearSpeech(pcm: Uint8Array<ArrayBuffer>): Promise<string> {
  let message = '답이 없습니다. 처음이면 잠시 뒤 다시'
  try {
    const response = await fetch('./api/hear', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: pcm, signal: AbortSignal.timeout(HEAR_MS) })
    const body = await response.json()
    if (response.ok) return body.text
    message = '음성 인식을 켜지 못했습니다'
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(message)
}

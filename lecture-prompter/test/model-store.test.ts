import { afterEach, expect, test, vi } from 'vitest'
import { download, FILES } from '../src/asr/model-store'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

test('응답이 끊기면 기다리지 않고 오류로 끝난다', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))))
  const result = download(FILES[1], () => {}).catch(e => e.message)
  await vi.advanceTimersByTimeAsync(20000)
  expect(await result).toContain('멈췄습니다')
})
test('크기가 다르거나 내용이 다르면 저장하지 않는다', async () => {
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(10)))
  await expect(download(FILES[3], () => {})).rejects.toThrow('끝까지')
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(FILES[3].size)))
  await expect(download(FILES[3], () => {})).rejects.toThrow('손상')
})

// 안경과 폰 저장소를 한 번에 하나씩만 부른다. 그림을 보내는 동안 저장을 함께 부르면 연결이 끊길 수 있다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'

const QUEUED = new Set<PropertyKey>(['createStartUpPageContainer', 'rebuildPageContainer', 'textContainerUpgrade', 'updateImageRawData', 'getLocalStorage', 'setLocalStorage', 'audioControl'])

export function inTurn(bridge: EvenAppBridge): EvenAppBridge {
  let last: Promise<unknown> = Promise.resolve()
  return new Proxy(bridge, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      if (typeof value !== 'function') return value
      if (!QUEUED.has(key)) return value.bind(target)
      return (...args: unknown[]) => {
        const result = last.then(() => value.apply(target, args))
        // 앞의 호출이 실패해도 다음 호출은 이어진다.
        last = result.catch(() => {})
        return result
      }
    },
  })
}

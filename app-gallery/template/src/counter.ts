// 앱의 동작. 안경 없이 시험할 수 있게 SDK를 쓰지 않는다.
export type Action = 'tap' | 'down' | 'up'

export const next = (count: number, action: Action) => (action === 'tap' ? count + 1 : action === 'down' ? Math.max(0, count - 1) : 0)

/** 안경에 보이는 글. 576×288 화면이라 짧게 쓴다. */
export const screenText = (count: number) => `횟수 ${count}\n누르면 1 늘어납니다`

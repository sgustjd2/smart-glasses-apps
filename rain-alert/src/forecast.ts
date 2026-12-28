// 서버와 앱이 함께 쓰는 모양

/** end까지의 한 시간. temp는 그 시간이 시작할 때의 기온, end는 밀리초, mm는 그 한 시간의 강수량, chance는 강수 확률(모르면 null) */
export type Hour = { end: number; temp: number; mm: number; snow: boolean; chance: number | null }
export type Forecast = { temp: number; wet: boolean; snow: boolean; hours: Hour[] }
export type RelayError = 'quota' | 'upstream' | 'bad'

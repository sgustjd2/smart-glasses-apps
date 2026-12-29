// 서버와 앱이 함께 쓰는 모양

/** end까지의 한 시간. temp는 그 시간이 시작할 때의 기온, end는 밀리초, mm는 그 한 시간의 강수량, chance는 강수 확률(모르면 null) */
/** 미세먼지와 초미세먼지(㎍/㎥). 측정소 값이 아니라 모델 예측이다 */
export type Air = { pm10: number; pm25: number }
export type Hour = { end: number; temp: number; mm: number; snow: boolean; chance: number | null; air?: Air }
export type Forecast = { temp: number; wet: boolean; snow: boolean; hours: Hour[]; air?: Air }
export type RelayError = 'quota' | 'upstream' | 'bad'

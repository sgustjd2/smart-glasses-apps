// 먼지 값을 환경부의 네 등급으로 바꾼다.
import type { Air } from './forecast.ts'

const GRADES = ['좋음', '보통', '나쁨', '매우나쁨']
/** 등급의 위쪽 끝(㎍/㎥) */
const PM10 = [30, 80, 150]
const PM25 = [15, 35, 75]
const level = (value: number, limits: number[]) => limits.filter((limit) => Math.round(value) > limit).length

export const gradesOf = (air: Air) => ({ pm10: GRADES[level(air.pm10, PM10)], pm25: GRADES[level(air.pm25, PM25)] })
export const worstOf = (air: Air) => GRADES[Math.max(level(air.pm10, PM10), level(air.pm25, PM25))]
/** 둘 중 하나라도 나쁨이면 마스크 */
export const needsMask = (air?: Air) => !!air && (level(air.pm10, PM10) >= 2 || level(air.pm25, PM25) >= 2)

export function dustLine(air: Air): string {
  const g = gradesOf(air)
  return g.pm10 === g.pm25 ? `미세·초미세 ${g.pm10}` : `미세 ${g.pm10} · 초미세 ${g.pm25}`
}

export const advice = (umbrella: boolean, air?: Air) =>
  needsMask(air) ? (umbrella ? '우산과 마스크 챙기세요' : '마스크 챙기세요') : umbrella ? '우산 챙기세요' : ''

// LG 응답을 앱용 상태로 바꾼다. 네트워크도 시계도 쓰지 않는다.
// 필드 이름 출처: https://smartsolution.developer.lge.com/en/apiManage/device_profile
import type { Power } from '../src/protocol.ts'

export type Reading = { power: Power | null; summary: string; heating: boolean }

/**
 * 켜고 끌 수 있는 가전과 전원 속성. 여기 없으면 LG가 허락해도 제어하지 않는다.
 * 열을 쓰는 제품(오븐, 전기레인지, 전자레인지, 보일러, 온수기, 건조기, 스타일러, 식기세척기, 세탁기, 신발관리기)과
 * 전기레인지 위에서 쓰는 후드는 일부러 뺐다.
 */
const POWER_KEYS: Record<string, string> = {
  DEVICE_AIR_CONDITIONER: 'airConOperationMode',
  DEVICE_AIR_PURIFIER: 'airPurifierOperationMode',
  DEVICE_AIR_PURIFIER_FAN: 'airFanOperationMode',
  DEVICE_DEHUMIDIFIER: 'dehumidifierOperationMode',
  DEVICE_HUMIDIFIER: 'humidifierOperationMode',
  DEVICE_CEILING_FAN: 'ceilingfanOperationMode',
  DEVICE_VENTILATOR: 'ventOperationMode',
}

/** 전원 상태만 읽는 가전 */
const READ_ONLY_POWER_KEYS: Record<string, string> = {
  DEVICE_HOOD: 'hoodOperationMode',
  DEVICE_SYSTEM_BOILER: 'boilerOperationMode',
  DEVICE_WATER_HEATER: 'waterHeaterOperationMode',
}

const NAMES: Record<string, string> = {
  DEVICE_AIR_CONDITIONER: '에어컨', DEVICE_AIR_PURIFIER: '공기청정기', DEVICE_AIR_PURIFIER_FAN: '청정팬',
  DEVICE_DEHUMIDIFIER: '제습기', DEVICE_HUMIDIFIER: '가습기', DEVICE_CEILING_FAN: '실링팬', DEVICE_VENTILATOR: '환기',
  DEVICE_REFRIGERATOR: '냉장고', DEVICE_KIMCHI_REFRIGERATOR: '김치냉장고', DEVICE_WINE_CELLAR: '와인셀러',
  DEVICE_WASHER: '세탁기', DEVICE_DRYER: '건조기', DEVICE_WASHTOWER: '워시타워', DEVICE_STYLER: '스타일러',
  DEVICE_DISH_WASHER: '식기세척기', DEVICE_OVEN: '오븐', DEVICE_COOKTOP: '전기레인지', DEVICE_MICROWAVE_OVEN: '전자레인지',
  DEVICE_HOOD: '후드', DEVICE_ROBOT_CLEANER: '로봇청소기', DEVICE_STICK_CLEANER: '무선청소기',
  DEVICE_WATER_PURIFIER: '정수기', DEVICE_WATER_HEATER: '온수기', DEVICE_SYSTEM_BOILER: '보일러',
}

const MODES: Record<string, string> = {
  COOL: '냉방', HEAT: '난방', AUTO: '자동', AIR_DRY: '제습', FAN: '송풍', AIR_CLEAN: '공기청정', ENERGY_SAVING: '절전',
}

const RUN_STATES: Record<string, string> = {
  POWER_OFF: '꺼짐', INITIAL: '대기', PAUSE: '일시정지', RUNNING: '작동 중', DETECTING: '감지 중', RESERVED: '예약됨',
  END: '완료', COMPLETE: '완료', ERROR: '오류', SLEEP: '절전', SOAKING: '불림', RINSING: '헹굼', SPINNING: '탈수', DRYING: '건조 중',
  COOLING: '식힘', WRINKLE_CARE: '구김 방지', PREHEATING: '예열 중', COOKING_IN_PROGRESS: '조리 중', DONE: '완료',
  CLEANING: '청소 중', HOMING: '복귀 중', CHARGING: '충전 중', CHARGING_COMPLETE: '충전 완료',
}
/** 남은 시간이 의미 없는 상태 */
const IDLE_STATES = ['POWER_OFF', 'INITIAL', 'END', 'COMPLETE', 'DONE', 'ERROR', 'SLEEP', 'RESERVED']

const LOCATIONS: Record<string, string> = {
  FRIDGE: '냉장', FREEZER: '냉동', CONVERTIBLE: '변환칸', MAIN: '메인', MINI: '미니', UPPER: '위', LOWER: '아래',
}

type Json = Record<string, any>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')
const locationOf = (v: Json) => {
  const name = v.locationName ?? v.location?.locationName
  return typeof name === 'string' ? (LOCATIONS[name] ?? name) : ''
}

export const kindName = (deviceType: string) => NAMES[deviceType] ?? '가전'

function powerOf(deviceType: string, state: Json): Power | null {
  const value = state.operation?.[POWER_KEYS[deviceType] ?? READ_ONLY_POWER_KEYS[deviceType]]
  return value === 'POWER_ON' ? 'on' : value === 'POWER_OFF' ? 'off' : null
}

function runText(part: Json): string {
  const code = part.runState?.currentState
  if (typeof code !== 'string') return ''
  const text = RUN_STATES[code]
  if (!text) return code
  const minutes = (Number(part.timer?.remainHour) || 0) * 60 + (Number(part.timer?.remainMinute) || 0)
  if (IDLE_STATES.includes(code) || minutes <= 0) return text
  const h = Math.floor(minutes / 60)
  return `${text} ${[h && `${h}시간`, minutes % 60 && `${minutes % 60}분`].filter(Boolean).join(' ')} 남음`
}

function cooktopText(zones: Json[]): string {
  const states = zones.map((z) => z?.cookingZone?.currentState)
  // 하나라도 모르면 "꺼짐"이라고 하지 않는다.
  if (!states.length || states.some((s) => typeof s !== 'string')) return ''
  const on = states.filter((s) => s !== 'POWER_OFF').length
  return on ? `${on}개 꺼지지 않음` : '모두 꺼짐'
}

function objectText(deviceType: string, state: Json, power: Power | null): string {
  if (deviceType === 'DEVICE_WASHTOWER') {
    return join([['washer', '세탁'], ['dryer', '건조']].map(([key, name]) => {
      const part = Array.isArray(state[key]) ? state[key][0] : state[key]
      const text = isObject(part) ? runText(part) : ''
      return text && `${name} ${text}`
    }))
  }
  if (deviceType === 'DEVICE_AIR_CONDITIONER') {
    const t = state.temperature
    if (power === 'off') return isNumber(t?.currentTemperature) ? `실내 ${t.currentTemperature}°` : ''
    const mode = state.airConJobMode?.currentJobMode
    return [MODES[mode] ?? mode, isNumber(t?.targetTemperature) && `${t.targetTemperature}°`].filter(Boolean).join(' ')
  }
  const doors: unknown[] = Array.isArray(state.doorStatus) ? state.doorStatus : [state.doorStatus]
  const temps: unknown[] = Array.isArray(state.temperature) ? state.temperature : []
  const humidity = state.humidity?.currentHumidity ?? state.airQualitySensor?.humidity
  return join([
    doors.some((d) => isObject(d) && d.doorState === 'OPEN') && '문 열림',
    runText(state),
    ...temps.map((t) => isObject(t) && isNumber(t.targetTemperature) && `${locationOf(t)} ${t.targetTemperature}°`.trim()),
    isNumber(humidity) && `습도 ${humidity}%`,
  ])
}

export function readState(deviceType: string, state: unknown): Reading {
  if (Array.isArray(state)) {
    const parts = state.filter(isObject)
    const summary = deviceType === 'DEVICE_COOKTOP'
      ? cooktopText(state)
      : join(parts.map((p) => {
        const text = runText(p)
        return text && (parts.length > 1 ? `${locationOf(p)} ${text}`.trim() : text)
      }))
    return { power: null, summary, heating: false }
  }
  if (!isObject(state)) return { power: null, summary: '', heating: false }
  const power = powerOf(deviceType, state)
  const warm = state.airFlow?.warmMode ?? state.humidity?.warmMode
  return {
    power,
    summary: objectText(deviceType, state, power),
    heating: state.airConJobMode?.currentJobMode === 'HEAT' || (warm !== undefined && warm !== 'WARM_OFF'),
  }
}

/** 허용 목록에 있고, 가전 프로필도 쓰기를 허락한 제어 */
export function writableActions(deviceType: string, profile: unknown): Power[] {
  const key = POWER_KEYS[deviceType]
  const property = key && isObject(profile) ? profile.property?.operation?.[key] : null
  if (!isObject(property) || !property.mode?.includes('w')) return []
  const values: unknown = property.value?.w
  if (!Array.isArray(values)) return []
  return (['on', 'off'] as const).filter((a) => values.includes(a === 'on' ? 'POWER_ON' : 'POWER_OFF'))
}

export function controlPayload(deviceType: string, action: Power): object | null {
  const key = POWER_KEYS[deviceType]
  return key ? { operation: { [key]: action === 'on' ? 'POWER_ON' : 'POWER_OFF' } } : null
}

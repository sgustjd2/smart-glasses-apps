// 토큰 없이 시험할 때 쓰는 가상 LG. 실제 LG 응답과 같은 모양으로 답한다. 이름과 ID는 모두 지어낸 것이다.
import { type LgApi, LgError } from './lg.ts'

type Fake = {
  type: string
  alias: string
  key?: string
  state: any
  /** 상태 조회가 몇 번째부터 어떤 오류를 내는지 */
  readError?: { from: number; code: string | null }
  /** delay: 접수했지만 상태가 안 바뀜, 코드: 거절 */
  control?: 'delay' | string
}

const FAKES: Fake[] = [
  {
    type: 'DEVICE_AIR_CONDITIONER', alias: '거실 에어컨', key: 'airConOperationMode',
    state: {
      airConJobMode: { currentJobMode: 'COOL' }, operation: { airConOperationMode: 'POWER_ON' },
      temperature: { currentTemperature: 26.5, targetTemperature: 24, unit: 'C' },
    },
  },
  {
    type: 'DEVICE_DEHUMIDIFIER', alias: '옷방 제습기', key: 'dehumidifierOperationMode',
    state: { operation: { dehumidifierOperationMode: 'POWER_OFF' }, humidity: { currentHumidity: 62, targetHumidity: 50 } },
  },
  {
    type: 'DEVICE_AIR_PURIFIER', alias: '안방 공기청정기', key: 'airPurifierOperationMode',
    state: {}, readError: { from: 1, code: '1222' },
  },
  {
    type: 'DEVICE_WASHER', alias: '세탁기',
    state: [{ location: { locationName: 'MAIN' }, runState: { currentState: 'RUNNING' }, timer: { remainHour: 0, remainMinute: 32 } }],
  },
  {
    type: 'DEVICE_COOKTOP', alias: '인덕션',
    state: ['LEFT_FRONT', 'RIGHT_FRONT'].map((locationName) => ({ location: { locationName }, cookingZone: { currentState: 'POWER_OFF' } })),
  },
  {
    type: 'DEVICE_HUMIDIFIER', alias: '작은방 가습기', key: 'humidifierOperationMode',
    state: { operation: { humidifierOperationMode: 'POWER_ON' }, airQualitySensor: { humidity: 45 } }, control: 'delay',
  },
  {
    type: 'DEVICE_CEILING_FAN', alias: '거실 실링팬', key: 'ceilingfanOperationMode',
    state: { operation: { ceilingfanOperationMode: 'POWER_OFF' } }, control: '2303',
  },
  {
    type: 'DEVICE_VENTILATOR', alias: '환기 시스템', key: 'ventOperationMode',
    state: { operation: { ventOperationMode: 'POWER_ON' } }, readError: { from: 2, code: null },
  },
]

export function createFakeLg(): LgApi {
  const fakes = structuredClone(FAKES)
  const reads = fakes.map(() => 0)
  const index = (id: string) => Number(id.replace('fake-', ''))
  const pause = () => new Promise((r) => setTimeout(r, 300))
  return {
    async devices() {
      await pause()
      return fakes.map((f, i) => ({ deviceId: `fake-${i}`, deviceInfo: { deviceType: f.type, alias: f.alias } }))
    },
    async profile(id) {
      const { key } = fakes[index(id)]
      return { property: { operation: key ? { [key]: { type: 'enum', mode: ['r', 'w'], value: { w: ['POWER_ON', 'POWER_OFF'] } } } : {} } }
    },
    async state(id) {
      await pause()
      const f = fakes[index(id)]
      if (f.readError && ++reads[index(id)] >= f.readError.from) throw new LgError(f.readError.code, f.readError.code ? 416 : 503)
      return structuredClone(f.state)
    },
    async control(id, payload) {
      await pause()
      const f = fakes[index(id)]
      if (f.control === 'delay') throw new LgError('2209', 400)
      if (f.control) throw new LgError(f.control, 400)
      Object.assign(f.state.operation, (payload as any).operation)
    },
  }
}

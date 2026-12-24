import test from 'node:test'
import assert from 'node:assert/strict'
import { controlPayload, readState, writableActions } from '../server/appliance.ts'

const power = (key: string, w: string[], mode = ['r', 'w']) => ({
  property: { operation: { [key]: { type: 'enum', mode, value: { r: ['POWER_ON', 'POWER_OFF'], w } } } },
})
const BOTH = ['POWER_ON', 'POWER_OFF']

test('에어컨: 전원, 모드, 온도', () => {
  const state = {
    airConJobMode: { currentJobMode: 'COOL' },
    operation: { airConOperationMode: 'POWER_ON' },
    temperature: { currentTemperature: 26.5, targetTemperature: 24, unit: 'C' },
  }
  assert.deepEqual(readState('DEVICE_AIR_CONDITIONER', state), { power: 'on', summary: '냉방 24°', heating: false })
  state.operation.airConOperationMode = 'POWER_OFF'
  assert.deepEqual(readState('DEVICE_AIR_CONDITIONER', state), { power: 'off', summary: '실내 26.5°', heating: false })
})

test('전원 값이 없거나 처음 보는 값이면 꺼짐이 아니라 모름', () => {
  assert.equal(readState('DEVICE_AIR_CONDITIONER', {}).power, null)
  assert.equal(readState('DEVICE_AIR_CONDITIONER', { operation: { airConOperationMode: 'NEW' } }).power, null)
  assert.equal(readState('DEVICE_AIR_CONDITIONER', null).power, null)
  assert.deepEqual(readState('DEVICE_FUTURE', { a: 1 }), { power: null, summary: '', heating: false })
})

test('난방·온열 상태를 알아본다', () => {
  const heat = { airConJobMode: { currentJobMode: 'HEAT' }, operation: { airConOperationMode: 'POWER_OFF' } }
  assert.equal(readState('DEVICE_AIR_CONDITIONER', heat).heating, true)
  assert.equal(readState('DEVICE_AIR_PURIFIER_FAN', { airFlow: { warmMode: 'WARM_ON' } }).heating, true)
  assert.equal(readState('DEVICE_AIR_PURIFIER_FAN', { airFlow: { warmMode: 'WARM_OFF' } }).heating, false)
  assert.equal(readState('DEVICE_HUMIDIFIER', { humidity: { warmMode: 'WARM_ON' } }).heating, true)
})

test('세탁기는 배열, 워시타워는 묶음으로 온다', () => {
  const run = { runState: { currentState: 'RUNNING' }, timer: { remainHour: 1, remainMinute: 5 } }
  const off = { runState: { currentState: 'POWER_OFF' }, timer: { remainHour: 0, remainMinute: 0 } }
  assert.deepEqual(readState('DEVICE_WASHER', [{ location: { locationName: 'MAIN' }, ...run }]),
    { power: null, summary: '작동 중 1시간 5분 남음', heating: false })
  assert.equal(readState('DEVICE_WASHER', [
    { location: { locationName: 'MAIN' }, ...run }, { location: { locationName: 'MINI' }, ...off },
  ]).summary, '메인 작동 중 1시간 5분 남음 · 미니 꺼짐')
  assert.equal(readState('DEVICE_WASHTOWER', { washer: off, dryer: run }).summary, '세탁 꺼짐 · 건조 작동 중 1시간 5분 남음')
})

test('멈춘 가전에는 남은 시간을 붙이지 않고, 모르는 상태는 원문을 보여 준다', () => {
  const s = (currentState: string) =>
    readState('DEVICE_DRYER', { runState: { currentState }, timer: { remainHour: 0, remainMinute: 40 } }).summary
  assert.equal(s('END'), '완료')
  assert.equal(s('BRAND_NEW'), 'BRAND_NEW')
})

test('냉장고: 칸별 온도와 문', () => {
  assert.equal(readState('DEVICE_REFRIGERATOR', {
    doorStatus: [{ locationName: 'MAIN', doorState: 'OPEN' }],
    temperature: [
      { locationName: 'FRIDGE', targetTemperature: 3, unit: 'C' },
      { locationName: 'FREEZER', targetTemperature: -18, unit: 'C' },
    ],
  }).summary, '문 열림 · 냉장 3° · 냉동 -18°')
})

test('인덕션: 쓰는 화구 수, 모르면 모름', () => {
  const zone = (currentState: string) => ({ cookingZone: { currentState } })
  assert.equal(readState('DEVICE_COOKTOP', [zone('POWER_OFF'), zone('COOKING')]).summary, '1개 꺼지지 않음')
  assert.equal(readState('DEVICE_COOKTOP', [zone('POWER_OFF'), zone('POWER_OFF')]).summary, '모두 꺼짐')
  assert.equal(readState('DEVICE_COOKTOP', [zone('POWER_OFF'), {}]).summary, '')
})

test('제어는 허용 목록과 프로필이 모두 허락한 값만', () => {
  assert.deepEqual(writableActions('DEVICE_AIR_CONDITIONER', power('airConOperationMode', BOTH)), ['on', 'off'])
  assert.deepEqual(writableActions('DEVICE_AIR_CONDITIONER', power('airConOperationMode', ['POWER_OFF'])), ['off'])
  assert.deepEqual(writableActions('DEVICE_AIR_CONDITIONER', power('airConOperationMode', BOTH, ['r'])), [])
  assert.deepEqual(writableActions('DEVICE_AIR_CONDITIONER', null), [])
})

test('열을 쓰는 제품은 프로필이 허락해도 제어하지 않는다', () => {
  for (const [type, key] of [
    ['DEVICE_OVEN', 'ovenOperationMode'], ['DEVICE_COOKTOP', 'operationMode'], ['DEVICE_MICROWAVE_OVEN', 'operationMode'],
    ['DEVICE_WATER_HEATER', 'waterHeaterOperationMode'], ['DEVICE_SYSTEM_BOILER', 'boilerOperationMode'],
    ['DEVICE_DRYER', 'dryerOperationMode'], ['DEVICE_STYLER', 'stylerOperationMode'],
    ['DEVICE_DISH_WASHER', 'dishWasherOperationMode'], ['DEVICE_WASHER', 'washerOperationMode'],
    ['DEVICE_SHOE_CARE', 'operationMode'], ['DEVICE_SHOES_CARE', 'operationMode'],
    ['DEVICE_HOOD', 'hoodOperationMode'], ['DEVICE_FUTURE', 'operationMode'],
  ]) {
    assert.deepEqual(writableActions(type, power(key, BOTH)), [], type)
    assert.equal(controlPayload(type, 'on'), null, type)
    assert.equal(controlPayload(type, 'off'), null, type)
  }
})

test('제어 명령 형식', () => {
  assert.deepEqual(controlPayload('DEVICE_CEILING_FAN', 'on'), { operation: { ceilingfanOperationMode: 'POWER_ON' } })
  assert.deepEqual(controlPayload('DEVICE_VENTILATOR', 'off'), { operation: { ventOperationMode: 'POWER_OFF' } })
})

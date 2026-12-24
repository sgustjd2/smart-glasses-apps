// 중계 서버와 안경 앱이 주고받는 형식. 양쪽이 이 파일을 함께 쓴다.

export type Power = 'on' | 'off'

export type Appliance = {
  /** 서버가 만든 별칭. LG 가전 ID는 서버 밖으로 나가지 않는다 */
  id: string
  name: string
  /** offline: 가전이 LG 서버와 끊김, error: 이번에 상태를 읽지 못함(값은 마지막으로 읽은 것) */
  link: 'ok' | 'offline' | 'error'
  /** 켜짐·꺼짐을 알 수 없거나 해당하지 않으면 null */
  power: Power | null
  /** '냉방 24°'처럼 짧은 상태. 없으면 빈 문자열 */
  summary: string
  /** 서버가 이 값을 LG에서 읽은 뒤 지난 시간. 읽은 적이 없으면 null */
  ageMs: number | null
  /** 지금 할 수 있는 제어 */
  actions: Power[]
}

/** LG 쪽 문제 */
export type LgProblem = 'lg-auth' | 'lg-limit' | 'lg-down'

export type ListResponse = { appliances: Appliance[] | null; problem: LgProblem | null }

/** confirmed: 다시 읽어 확인함, failed: 실행되지 않음, unknown: 실행됐는지 모름 */
export type ControlResponse = {
  result: 'confirmed' | 'failed' | 'unknown'
  reason: string
  appliance: Appliance | null
}

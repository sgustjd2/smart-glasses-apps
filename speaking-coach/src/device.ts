// 안경 기종에 따라 달라지는 값과, 실제 강의에서 맞춰 볼 값. 현재 값은 G2와 합성 음성 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288
export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
export const BODY_LINES = 2
/** 줄마다 상자를 따로 둔다. 상자의 왼쪽 여백과 줄 간격(px) */
export const ROW_X = 8
export const ROW_PITCH = 46
export const boxHeight = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

/** 한 번 민 것이 여러 번 들어올 때, 이 간격 안의 반복은 버린다 */
export const SWIPE_GAP_MS = 500
/** 밀기를 누르기로 잘못 보고할 때가 있다고 해서, 마지막 밀기 뒤 이 시간 안의 누르기는 버린다 */
export const TAP_GUARD_MS = 1500

/** 안경 마이크: 16kHz, 16비트, 한 채널 */
export const SAMPLE_RATE = 16000

/** 빠르기는 최근 이만큼(초)을 보고 정한다. 짧으면 문장 하나에 흔들린다 */
export const WINDOW_SEC = 30
/** 평소의 이 배를 넘으면 빠르다고 본다 */
export const FAST = 1.15
/** 이만큼(초) 이어져야 알린다 */
export const FAST_HOLD_SEC = 5
/** 같은 알림은 이만큼(초) 지나야 다시 한다 */
export const FAST_AGAIN_SEC = 120
/** 이보다 길게(초) 조용하면 쉰 것으로 본다. 숨 고르기는 쉰 것이 아니다 */
export const BREAK_SEC = 1.5
/** 쉬지 않고 이만큼(초) 말하면 알린다 */
export const LONG_SEC = 180
export const LONG_AGAIN_SEC = 120
/** 알림을 띄워 두는 시간 */
export const ALERT_MS = 7000

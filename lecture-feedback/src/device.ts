// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 한 줄에 쓰는 글의 최대 폭(px) */
export const LINE_WIDTH = 544
/** 질문 본문이 차지하는 최대 줄 수 */
export const QUESTION_LINES = 4
/** 상자의 왼쪽 여백과 줄 간격(px) */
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
/** 두 번 누르기 직전에 온 한 번 누르기를 그 일부로 보는 간격 */
export const DOUBLE_TAP_MS = 500
/** 완료 확인이 뜬 뒤 이 시간 안의 누르기는 버린다. 한 번 누른 것이 두 번 들어와도 완료되지 않는다 */
export const CONFIRM_GUARD_MS = 700
/** 완료 확인을 그대로 두면 이 시간 뒤 취소한다 */
export const CONFIRM_TIMEOUT_MS = 8000

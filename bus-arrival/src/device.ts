// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 한 줄에 쓰는 글의 최대 폭(px) */
export const LINE_WIDTH = 560
/** 안경에 한 번에 보여 주는 버스 수. 버스 하나에 한 줄을 쓴다 */
export const BODY_LINES = 6
/** 큰 글자의 높이와, 그 아래에 글로 보여 주는 줄 수 */
export const BIG_HEIGHT = 104
export const BIG_LINES = 3
export const boxHeight = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

/** 한 번 민 것이 여러 번 들어올 때, 이 간격 안의 반복은 버린다 */
export const SWIPE_GAP_MS = 500
/** 밀기를 누르기로 잘못 보고할 때가 있다고 해서, 마지막 밀기 뒤 이 시간 안의 누르기는 버린다 */
export const TAP_GUARD_MS = 1500

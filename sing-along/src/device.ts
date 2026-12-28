// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 한 줄에 쓰는 글의 최대 폭(px) */
export const LINE_WIDTH = 544
/** 지금 부를 소절에 쓰는 줄 수 */
export const BODY_LINES = 2
/** 이어질 소절에 쓰는 줄 수 */
export const NEXT_LINES = 2
/** 상자의 왼쪽 여백(px) */
export const ROW_X = 8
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
/** 안경에 글이 늦게 나오는 만큼 소절을 먼저 넘긴다. 실제 안경에서 재지 않은 값이다 */
export const LEAD_MS = 300

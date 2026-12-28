// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
/** 한 줄짜리 글 상자 높이: 줄 높이 27 + 위아래 여백 8 */
export const LINE_BOX_HEIGHT = 35
/** 줄마다 상자를 따로 둔다. 상자의 왼쪽 여백과 줄 간격(px) */
export const ROW_X = 8
export const ROW_PITCH = 46
/** 한 줄에 쓰는 글의 최대 폭(px). 넘치면 …로 줄이므로 글 상자 한도 999바이트에 닿지 않는다 */
export const LINE_WIDTH = 544

/** 큰 글자의 높이 */
export const BIG_HEIGHT = 72

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

/** 한 번 민 것이 여러 번 들어올 때, 이 간격 안의 반복은 버린다 */
export const SWIPE_GAP_MS = 500
/** 밀기를 누르기로 잘못 보고할 때가 있다고 해서, 마지막 밀기 뒤 이 시간 안의 누르기는 버린다 */
export const TAP_GUARD_MS = 1500

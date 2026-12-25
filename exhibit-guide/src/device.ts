// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 그림 상자 하나의 최대 크기 */
export const MAP_WIDTH = 288
export const MAP_HEIGHT = 144
/** 약도와 글 사이 */
export const MAP_GAP = 8
/** 본문 줄 수. 약도 높이와 맞춘다 */
export const BODY_LINES = 5
export const boxHeight = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2
/** 상자 안에 들어가는 한 줄의 폭 */
export const lineWidth = (box: number) => box - BOX_PADDING * 2 - 8

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

/** 한 번 민 것이 여러 번 들어올 때, 이 간격 안의 반복은 버린다 */
export const SWIPE_GAP_MS = 500
/** 밀기를 누르기로 잘못 보고할 때가 있다고 해서, 마지막 밀기 뒤 이 시간 안의 누르기는 버린다 */
export const TAP_GUARD_MS = 1500

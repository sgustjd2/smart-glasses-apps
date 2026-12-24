// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576

export const BOX_PADDING = 4
/** 제목 한 줄, 본문 세 줄. 상자 높이는 줄 수 × 27 + 8 */
export const TITLE_BOX = { yPosition: 150, height: 35 }
export const BODY_LINES = 3
export const BODY_BOX = { yPosition: 193, height: 89 }
/** 한 줄에 쓰는 글의 최대 폭(px). 넘치면 …로 줄이므로 글 상자 한도 999바이트에 닿지 않는다 */
export const LINE_WIDTH = 560

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

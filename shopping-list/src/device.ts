// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 한 줄에 쓰는 글의 최대 폭(px) */
export const LINE_WIDTH = 544
/** 본문을 한 번에 보여 주는 줄 수 */
export const BODY_LINES = 3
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
/** 두 번 누르기 직전에 온 한 번 누르기를 그 일부로 보는 간격 */
export const DOUBLE_TAP_MS = 500

export const MIC_RATE = 16000
/** 이보다 크면 말소리로 본다. 합성 음성 기준이며 실제 마이크에서 조정해야 한다 */
export const SPEECH_RMS = 0.02
/** 말을 한 뒤 이만큼 조용하면 다 말한 것으로 본다 */
export const QUIET_END_MS = 900
/** 매장이 시끄러워 끝을 못 찾아도 여기서 끊는다 */
export const LISTEN_MAX_MS = 7000
/** 알아들은 금액이 막 떴을 때의 누르기는 버린다. 보지 못한 금액이 담기는 일을 막는다 */
export const CHOOSE_GUARD_MS = 1000

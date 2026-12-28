// 안경 기종에 따라 달라지는 값. 현재 값은 G2 기준이다.

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288

export const BOX_PADDING = 4
export const LINE_HEIGHT = 27
/** 밝은 글(발음, 고른 항목)에 쓰는 줄 수. 넘치면 다음 쪽으로 넘긴다 */
export const MAIN_LINES = 2
/** 어두운 글: 외국어 문장 두 줄과 한국어 한 줄 */
export const FOREIGN_LINES = 2
export const KOREAN_LINES = 1
export const SUB_LINES = FOREIGN_LINES + KOREAN_LINES
/** 목록에서 제목 아래 보이는 줄 수 */
export const BODY_LINES = 3
/** 한 줄에 쓰는 글의 최대 폭(px). 상자 안쪽 폭 552에서 여유를 뺐다. 다섯 줄이어도 글 상자 한도 999바이트에 닿지 않는다 */
export const LINE_WIDTH = 544
/** 상자의 왼쪽 여백과 줄 간격(px) */
export const ROW_X = 8
export const ROW_PITCH = 46

/** 글자 밝기(0~4) */
export const BRIGHT = 4
export const DIM = 2

/** 조작이 없을 때 화면을 비우기까지. 문장을 보며 말하는 시간을 생각해 길게 잡았다 */
export const HIDE_AFTER_MS = 30_000

/** 한 번 민 것이 겹쳐 들어오는 것을 무시하는 시간. 목록에서는 밀기 직후의 누르기도 이만큼 무시한다 */
export const SWIPE_GAP_MS = 500
/** 문장 화면에서 밀기 뒤에 누르기를 무시하는 시간. 밀기가 누르기로 잘못 들어와 소리가 나는 것을 막는다. 실기 미확인 */
export const SOUND_GUARD_MS = 1500
/** 화면이 바뀐 직후의 누르기를 무시하는 시간 */
export const SCREEN_GUARD_MS = 700
/** 누른 뒤 이 시간 안에 밀거나 두 번 누르면 소리를 내지 않는다 */
export const ARM_MS = 700

/** 대화에서 듣기만 하고 아무 일이 없으면 마이크를 끄기까지 */
export const TALK_IDLE_MS = 180_000
/** 내 말을 녹음하는 가장 긴 시간. 지나면 끝낸 것으로 본다 */
export const SAY_MAX_MS = 30_000

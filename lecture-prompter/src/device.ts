// 안경 기종에 따라 달라지는 값은 여기에만 둔다. 현재 값은 G2 기준이다.
export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288
export const LINE_HEIGHT = 27
export const PADDING = 4
export const TEXT_MAX_BYTES = 999 // 글 상자 하나의 한도(UTF-8). 한글은 333자
export const BODY_LINES = 4 // 한 번에 보여 줄 대본 줄 수
export const ROW_X = 8 // 상자의 왼쪽 여백
export const ROW_PITCH = 46 // 상자의 줄 간격. 줄마다 밝기를 바꾸려고 상자를 따로 두고, 읽기 쉽게 띄운다
export const TEXT_WIDTH = SCREEN_WIDTH - 2 * ROW_X - 2 * PADDING - 8 // 줄바꿈 여유 8px
export const BRIGHT = 4
export const DIM = 2
export const SWIPE_GUARD_MS = 400 // 한 번 밀 때 이벤트가 여러 번 오는 것을 막는다
// 연속으로 밀 때 G2가 밀기를 누르기로 잘못 보고한다는 사례가 있다(github.com/jarekbird/g2-tap-guard). 실기 미확인
export const TAP_AFTER_SWIPE_MS = 1500
export const MIC_SAMPLE_RATE = 16000
export const SPEECH_RMS = 0.025 // 이보다 크면 말소리로 본다. 합성 음성 기준이며 실제 마이크에서 조정해야 한다

/** 줄 수에 맞는 상자 높이. 이보다 낮으면 스크롤 막대가 생기고 글이 잘린다. */
export const boxHeight = (lines: number) => lines * LINE_HEIGHT + 2 * PADDING

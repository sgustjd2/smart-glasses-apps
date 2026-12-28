// 안경을 쓴 사람의 눈으로 본 모습: 배경 장면 위에 576×288 안경 화면을 겹치고 안경테를 덮는다.
import { el } from './dom.ts'
import type { Entry } from './catalog.ts'

const SCENES: Record<string, string> = { '강의·회의': 'class', '여행·외국어': 'station', '장보기·집안일': 'market', '외출·모임': 'street' }
const PLACES: Record<string, string> = { 'cooking-guide': 'kitchen', 'home-appliances': 'kitchen' }

/** 눌러 볼 수 있는 앱. 첫 화면 다음부터는 [그 화면을 만든 조작, 화면에 나온 글]. 그림은 각 앱의 시뮬레이터 캡처다. */
const STEPS: Record<string, [string, string][]> = {
  checklist: [['', '0/14 출장. 신분증, 지갑, 폰. 누르면 챙김'], ['누르기 두 차례', '2/14 출장. 지갑은 챙김, 다음은 폰'], ['누르기 열두 차례', '14/14 출장. 모두 챙겼습니다']],
  'cooking-guide': [['', '재료. 밥 1공기, 달걀 2개, 대파 1/2대, 간장 1큰술'], ['아래로 밀기', '1/5 대파를 송송 썰고 달걀을 풀어 둔다']],
  'daily-words': [['', '일본어 새 단어 乗り換える. 누르면 뜻'], ['누르기', '갈아타다. 신주쿠역에서 갈아타세요']],
  'parcel-track': [['', '1/2 운동화, CJ대한통운, 오늘 배달 중'], ['밀기', '2/2 책 세 권, 한진택배, 이동 중']],
  'trip-plan': [['', '1일차 10:30 간사이공항 도착'], ['밀기', '1일차 20분 뒤, 15:00 호텔 체크인'], ['누르기', '호텔 체크인 자세히 1/2장']],
  'split-bill': [['', '총 84,000원 2명, 한 사람 42,000원'], ['위로 세 번 밀기', '총 84,000원 5명, 한 사람 16,800원']],
  'lecture-timer': [['', '누르면 시작, 55분. 1/3 도입'], ['누르기', '55분 남음. 1/3 도입, 제시간'], ['아래로 밀기', '55분 남음. 2/3 핵심 개념, 9분 빠름']],
  'slide-remote': [['', '1/4 50분 남음. 인사하고 오늘 순서를 말한다'], ['아래로 밀기', '2/4 50분 남음. 아래로 밀면 다음']],
  'speak-abroad': [['', '내 말 통역 일본어. 식당 7개, 교통 6개'], ['누르기', '교통 1/6. 이 전철 신주쿠에 가나요?'], ['누르기', '코노 덴샤와 신주쿠니 이키마스카? 이 전철 신주쿠에 가나요?']],
  'home-appliances': [['', '가전 1/8. 거실 에어컨 켜짐'], ['누르기', '거실 에어컨 끌까요? 취소가 골라져 있음'], ['밀기', '거실 에어컨 끌까요? 끄기가 골라져 있음'], ['누르기', '끄는 중입니다']],
  'shopping-list': [['', '우유 3,200원을 담을지 고르기'], ['누르기', '합계 3,200원, 우유']],
  'lecture-feedback': [['', '어려워요 7, 질문 3, 이해했어요 12'], ['누르기', '질문 1/3. 포인터는 왜 필요한가요?']],
}

/** 그림에서 글자가 있는 오른쪽 끝(576 기준). 읽지 못하면 576 */
function used(image: HTMLImageElement) {
  const canvas = el('canvas', { width: 576, height: 288 })
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return 576
  context.drawImage(image, 0, 0, 576, 288)
  const { data } = context.getImageData(0, 0, 576, 288)
  for (let x = 575; x > 0; x--) for (let y = 0; y < 288; y++) if (data[(y * 576 + x) * 4 + 3] > 40 && data[(y * 576 + x) * 4 + 1] > 40) return x + 1
  return 576
}

export function view(app: Pick<Entry, 'id' | 'category' | 'screen' | 'glassesImage' | 'maker'>): HTMLElement {
  // 다른 사람이 올린 앱이 같은 이름이어도 우리 캡처를 붙이지 않는다.
  const steps = app.maker === undefined ? STEPS[app.id] : undefined
  const scene = (app.maker === undefined && PLACES[app.id]) || SCENES[app.category] || 'class'
  const hud = el('img', { className: 'hud' })
  const box = el('div', { className: 'pov' }, el('img', { src: `images/view/${scene}.svg`, alt: '' }), hud, el('img', { src: 'images/view/frame.svg', alt: '', className: 'rim' }))
  const note = el('figcaption', { className: 'small' }, '시뮬레이터 화면을 배경 그림에 겹친 예상 모습입니다. 실제 크기와 밝기는 다를 수 있습니다.')
  const figure = el('figure', { className: 'wear' }, box)
  let at = 0
  const press = el('button', { type: 'button', className: 'button second' })
  const show = () => {
    const step = steps?.[at]
    hud.src = step ? `images/view/${app.id}-${at + 1}.png` : app.glassesImage
    hud.alt = step ? step[1] : app.screen.text
    const next = steps?.[at + 1]
    press.textContent = next ? next[0] : '처음부터 보기'
  }
  hud.onload = () => box.style.setProperty('--used', String(used(hud)))
  hud.onerror = () => hud.replaceWith(el('p', { className: 'hud lens-text' }, hud.alt))
  press.onclick = () => {
    at = steps && at + 1 < steps.length ? at + 1 : 0
    show()
  }
  show()
  if (steps) figure.append(el('div', { className: 'actions' }, el('span', { className: 'small' }, '눌러 보기'), press))
  figure.append(note)
  return figure
}

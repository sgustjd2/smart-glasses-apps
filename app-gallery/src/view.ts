// 앱 상세의 안경 화면 미리보기. 검은 바탕에 글자가 있는 부분만 크게 보여 주고, 눌러서 다음 화면을 본다.
import { el, lens } from './dom.ts'
import type { Entry } from './catalog.ts'
import type { Screen } from './screens.ts'

/** 눌러 볼 수 있는 앱. 화면마다 [그 화면을 만든 조작, 화면에 나온 글]. 그림은 각 앱의 시뮬레이터 캡처다. */
const STEPS: Record<string, [string, string][]> = {
  checklist: [
    ['', '0/14 · 출장 · 꼭 챙길 것\n□ 신분증\n□ 지갑\n□ 폰\n누르면 챙김'],
    ['누르기 두 차례', '2/14 · 출장 · 꼭 챙길 것\n■ 지갑\n□ 폰\n□ 교통편 예매 확인\n□ 노트북\n누르면 챙김'],
    ['누르기 열두 차례', '14/14 · 출장\n■ 상비약\n모두 챙겼습니다\n위로 밀면 다시 보기'],
  ],
  'cooking-guide': [
    ['', '재료\n밥 1공기\n달걀 2개\n대파 1/2대\n간장 1큰술\n다음: 대파를 송송 썰고 달걀을 풀어 둔다.'],
    ['아래로 밀기', '1/5\n대파를 송송 썰고 달걀을 풀어 둔다.\n다음: 약불에 기름을 두르고 대파를 2~3분 볶아 향을 낸다.'],
  ],
  'daily-words': [
    ['', '일본어 · 새 단어 · 10개 남음\n乗り換える\n누르면 뜻'],
    ['누르기', '일본어 · 새 단어 · 10개 남음\n乗り換える のりかえる · 노리카에루\n갈아타다\n新宿駅で乗り換えてください。\n신주쿠역에서 갈아타세요.\n누르면 외움 · 아래로 밀면 다시'],
  ],
  'parcel-track': [
    ['', '1/2 · 08:24 소식\n운동화 · CJ대한통운\n오늘 배달 중\n밀면 다른 택배'],
    ['밀기', '2/2 · 08:24 소식\n책 세 권 · 한진택배\n이동 중\n밀면 다른 택배'],
  ],
  'trip-plan': [
    ['', '1일차 12/27(일)\n10:30 간사이공항 도착\n다음: 15:00 호텔 체크인'],
    ['밀기', '1일차 12/27(일) · 20분 뒤\n15:00 호텔 체크인\n난바역 5번 출구\n예약번호 A1234\n1층 편의점 옆 계단으로 올라가서 프런트에 여권을 보여 주고 짐을\n누르면 자세히 · 다음: 18:30 저녁 식사'],
    ['누르기', '1일차 12/27(일) · 20분 뒤 · 1/2장\n15:00 호텔 체크인\n난바역 5번 출구\n예약번호 A1234\n1층 편의점 옆 계단으로 올라가서 프런트에 여권을 보여 주고 짐을\n아래로 밀면 이어집니다'],
  ],
  'split-bill': [
    ['', '총 84,000원 · 2명 · 100원 단위\n한 사람 42,000원\n모두 같은 금액\n위로 밀면 +1명 · 아래로 -1명 · 누르면 단위'],
    ['위로 세 번 밀기', '총 84,000원 · 5명 · 100원 단위\n한 사람 16,800원\n모두 같은 금액\n위로 밀면 +1명 · 아래로 -1명 · 누르면 단위'],
  ],
  'lecture-timer': [
    ['', '누르면 시작 · 55분\n1/3 도입'],
    ['누르기', '55분 남음\n1/3 도입 · 제시간'],
    ['아래로 밀기', '55분 남음\n2/3 핵심 개념 · 9분 빠름'],
  ],
  'slide-remote': [
    ['', '1/4 · 50분 남음\n인사하고 오늘 순서를 말한다.\n질문은 끝에 받는다.\n다음: 안경으로 넘기기'],
    ['아래로 밀기', '2/4 · 50분 남음\n아래로 밀면 다음, 위로 밀면 이전.\n다음: 노트가 긴 슬라이드'],
  ],
  'speak-abroad': [
    ['', '내 말 통역 · 일본어\n> 식당 7개\n교통 6개\n숙소 6개\n쇼핑 6개\n누르기 선택 · 밀기 이동 · 두 번 종료'],
    ['누르기', '교통 1/6\n> 이 전철 신주쿠에 가나요?\n표는 어디서 사나요?\n어디서 갈아타나요?\n이 주소로 가 주세요\n누르기 보기 · 밀기 이동 · 두 번 뒤로'],
    ['누르기', '저장된 문장\n코노 덴샤와 / 신주쿠니 이키마스카?\nこの電車は新宿に行きますか?\n이 전철 신주쿠에 가나요?\n누르기 폰이 읽기 · 두 번 뒤로'],
  ],
  'home-appliances': [
    ['', '가전 1/8\n> 거실 에어컨 · 켜짐 · 냉방 24°\n옷방 제습기 · 꺼짐 · 습도 62%\n안방 공기청정기 · 연결 끊김'],
    ['누르기', '지금 켜짐 · 냉방 24°\n거실 에어컨 · 끌까요?\n> 취소\n끄기'],
    ['밀기', '지금 켜짐 · 냉방 24°\n거실 에어컨 · 끌까요?\n취소\n> 끄기'],
    ['누르기', '거실 에어컨\n끄는 중입니다\n확인될 때까지 기다려 주세요'],
  ],
  'shopping-list': [
    ['', '합계 0원 → 3,200원\n> 우유 3,200원\n담지 않기\n누르면 담기 · 밀면 다른 금액'],
    ['누르기', '합계 3,200원 · 1가지\n우유 3,200원\n누르고 말하세요'],
  ],
  'lecture-feedback': [
    ['', '어려워요 7 · 질문 3\n이해했어요 12'],
    ['누르기', '질문 1/3\n포인터는 왜 필요한가요?'],
  ],
}

/** 눌러 보는 앱의 모든 화면을 담는 자리. 눌러도 글자 크기와 자리가 바뀌지 않는다. `images/view`의 그림에서 잰 값. */
const CROPS: Record<string, Screen['crop']> = {
  'checklist': { x: 4, y: 48, w: 184, h: 229 },
  'cooking-guide': { x: 4, y: 91, w: 463, h: 186 },
  'daily-words': { x: 5, y: 99, w: 309, h: 178 },
  'home-appliances': { x: 4, y: 159, w: 246, h: 116 },
  'lecture-feedback': { x: 5, y: 134, w: 198, h: 143 },
  'lecture-timer': { x: 4, y: 215, w: 199, h: 62 },
  'parcel-track': { x: 4, y: 99, w: 162, h: 178 },
  'shopping-list': { x: 4, y: 91, w: 226, h: 186 },
  'slide-remote': { x: 4, y: 91, w: 266, h: 186 },
  'speak-abroad': { x: 4, y: 64, w: 288, h: 217 },
  'split-bill': { x: 5, y: 153, w: 333, h: 124 },
  'trip-plan': { x: 4, y: 91, w: 520, h: 186 },
}

/** 안경 쓴 사람이 보는 모습. 화면 576×288 전체를 풍경에 겹친다. 검은 곳은 비쳐 보인다. */
export function pov(src: string, alt: string): HTMLElement {
  return el(
    'div',
    { className: 'pov' },
    el('img', { src: 'images/view/street.svg', alt: '', className: 'scene' }),
    el('img', { src, alt, className: 'hud' }),
  )
}

export function view(app: Pick<Entry, 'id' | 'screen' | 'glassesImage' | 'maker'>): HTMLElement {
  // 다른 사람이 올린 앱이 같은 이름이어도 우리 캡처를 붙이지 않는다.
  const steps = app.maker === undefined ? STEPS[app.id] : undefined
  const src = (i: number) => (steps ? `images/view/${app.id}-${i + 1}.png` : app.glassesImage)
  const box = el('div')
  const words = el('p', { className: 'words' })
  const read = el('details', { className: 'read' }, el('summary', {}, '화면에 나온 글 크게 보기'), words)
  const figure = el('figure', { className: 'wear' }, box)
  const crop = (steps && CROPS[app.id]) || app.screen.crop
  let at = 0
  let worn = false
  const modes = ['화면만', '안경 쓴 시점'].map((name, i) => {
    const button = el('button', { type: 'button', ariaPressed: String(i === 0) }, name)
    button.onclick = () => {
      worn = i === 1
      modes.forEach((other, j) => (other.ariaPressed = String(j === i)))
      show()
    }
    return button
  })
  figure.prepend(el('div', { className: 'modes', role: 'group', ariaLabel: '미리 보기 방식' }, ...modes))
  const press = el('button', { type: 'button', className: 'button second' })
  const show = () => {
    const text = steps ? steps[at][1] : app.screen.text
    words.textContent = text
    box.replaceChildren(worn ? pov(src(at), text) : lens({ screen: { text, crop }, glassesImage: src(at) }))
    const next = steps?.[at + 1]
    press.textContent = next ? next[0] : '처음부터 보기'
  }
  press.onclick = () => {
    at = steps && at + 1 < steps.length ? at + 1 : 0
    show()
  }
  show()
  // 글줄이 긴 화면은 좁은 화면에서 작게 보여, 글을 처음부터 펼쳐 둔다.
  read.open = crop.w > 400 && matchMedia('(max-width: 767px)').matches
  if (steps) figure.append(el('div', { className: 'actions' }, el('span', { className: 'small' }, '눌러 보기'), press))
  figure.append(el('figcaption', { className: 'small' }, '시뮬레이터 화면이라 실제 안경과 다를 수 있습니다. 시점 보기의 풍경은 예시입니다.'), read)
  return figure
}

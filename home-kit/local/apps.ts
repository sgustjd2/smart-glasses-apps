// 묶음에 든 앱. port는 이 컴퓨터 안의 포트, https는 폰에서 여는 Tailscale 주소의 포트다.
export type Need = 'ollama' | 'speech' | 'whisper' | 'talk' | 'buskey' | 'subwaykey' | 'bikekey' | 'ytkey' | 'sms' | 'mac' | 'claude'
/** 안내 화면에서 묶는 분류. 스토어의 분류와 같다 */
export const GROUPS = ['강의·회의', '외출·모임', '장보기·집안일', '여행·외국어'] as const
export type App = { id: string; name: string; what: string; port: number; https: number; needs: Need[]; group: (typeof GROUPS)[number] }

/** 켤 때 각자 받은 키를 넣어야 하는 앱 */
export const KEYS: Partial<Record<Need, string>> = { buskey: '공공데이터포털 인증키', subwaykey: '서울 실시간 지하철 인증키', bikekey: '서울 열린데이터광장 일반 인증키', ytkey: '유튜브 API 키' }
export const keyOf = (app: App) => app.needs.map((n) => KEYS[n]).find(Boolean)

export const APPS: App[] = [
  { id: 'daily-words', name: '오늘의 단어', what: '일본어와 영어 단어를 하나씩 외웁니다', port: 5375, https: 8449, needs: ['ollama'], group: '여행·외국어' },
  { id: 'meeting-notes', name: '회의 정리', what: '회의를 녹음하고 정한 것과 할 일을 요약합니다', port: 5365, https: 8448, needs: ['speech', 'ollama'], group: '강의·회의' },
  { id: 'parcel-track', name: '택배 위치', what: '택배 문자를 읽어 오는 택배를 보여 줍니다', port: 5355, https: 8446, needs: ['sms'], group: '장보기·집안일' },
  { id: 'split-bill', name: '더치페이 계산', what: '카드 문자의 금액을 사람 수로 나눕니다', port: 5345, https: 8447, needs: ['sms'], group: '외출·모임' },
  { id: 'bus-arrival', name: '버스 도착', what: '서울 정류장의 버스가 언제 오는지 봅니다', port: 5335, https: 8445, needs: ['buskey'], group: '외출·모임' },
  { id: 'live-chat', name: '방송 채팅', what: '내 유튜브 생방송의 채팅을 봅니다', port: 5385, https: 8450, needs: ['ytkey'], group: '강의·회의' },
  { id: 'lecture-timer', name: '강의 타이머', what: '남은 시간과 강의 진도를 봅니다', port: 5401, https: 8451, needs: [], group: '강의·회의' },
  { id: 'lecture-prompter', name: '강의 프롬프터', what: '말하는 속도에 맞춰 대본을 넘깁니다', port: 5402, https: 8452, needs: [], group: '강의·회의' },
  { id: 'speak-abroad', name: '내 말 통역', what: '일본어와 영어를 한글 발음으로 보고 대화를 옮깁니다', port: 5403, https: 8453, needs: ['talk'], group: '여행·외국어' },
  { id: 'cooking-guide', name: '요리 도우미', what: '레시피를 한 단계씩 보고 타이머를 켭니다', port: 5404, https: 8454, needs: [], group: '장보기·집안일' },
  { id: 'shopping-list', name: '장보기 계산', what: '담은 상품의 합계를 봅니다', port: 5405, https: 8455, needs: [], group: '장보기·집안일' },
  { id: 'trip-plan', name: '여행 일정', what: '지금 할 일과 다음 일정을 봅니다', port: 5406, https: 8456, needs: [], group: '여행·외국어' },
  { id: 'checklist', name: '챙길 것 확인', what: '짐과 장볼 것을 하나씩 확인합니다', port: 5407, https: 8457, needs: [], group: '장보기·집안일' },
  { id: 'sing-along', name: '따라 부르기', what: '노래 가사를 한 소절씩 봅니다', port: 5408, https: 8458, needs: [], group: '외출·모임' },
  { id: 'exhibit-guide', name: '전시관 안내', what: '전시 설명을 약도와 함께 봅니다', port: 5409, https: 8459, needs: [], group: '외출·모임' },
  { id: 'speaking-coach', name: '말하기 코치', what: '말이 빨라지거나 오래 쉬지 않으면 알립니다', port: 5410, https: 8460, needs: [], group: '강의·회의' },
  { id: 'next-event', name: '다음 일정', what: '내 캘린더의 다음 일정과 남은 시간을 봅니다', port: 5425, https: 8462, needs: [], group: '강의·회의' },
  { id: 'subway-arrival', name: '지하철 도착', what: '가까운 지하철역의 다음 열차를 봅니다', port: 5435, https: 8463, needs: ['subwaykey'], group: '외출·모임' },
  { id: 'commute', name: '출근길', what: '가까운 지하철과 버스를 한 화면에서 봅니다. 두 도착 앱의 인증키를 같이 씁니다', port: 5565, https: 8475, needs: [], group: '외출·모임' },
  { id: 'caption', name: '질문 자막', what: '누르고 들은 말을 글로 띄웁니다', port: 5575, https: 8476, needs: ['whisper'], group: '강의·회의' },
  { id: 'cave-light', name: '불빛 동굴', what: '길을 골라 동굴을 빠져나오는 짧은 게임', port: 5585, https: 8477, needs: [], group: '외출·모임' },
  { id: 'moment-mark', name: '순간 표시', what: '반지를 눌러 질문·중요한 순간의 시각을 남깁니다', port: 5605, https: 8479, needs: [], group: '강의·회의' },
  { id: 'walk-run', name: '걷기·달리기', what: '걷거나 달린 거리와 속도를 잽니다', port: 5595, https: 8478, needs: [], group: '외출·모임' },
  { id: 'bike-station', name: '자전거 대여소', what: '가까운 따릉이 대여소의 자전거 수를 봅니다', port: 5445, https: 8464, needs: ['bikekey'], group: '외출·모임' },
  { id: 'rain-alert', name: '비 알림', what: '앞으로 비나 눈이 오는지 봅니다', port: 5455, https: 8465, needs: [], group: '외출·모임' },
  { id: 'exchange-rate', name: '환율 보기', what: '현지 금액이 원화로 얼마인지 봅니다', port: 5465, https: 8466, needs: [], group: '여행·외국어' },
  { id: 'workout-timer', name: '운동 타이머', what: '운동과 휴식의 남은 시간을 봅니다', port: 5475, https: 8467, needs: [], group: '외출·모임' },
  { id: 'nearby-places', name: '주변 찾기', what: '가까운 편의점, 화장실, 카페, 약국을 찾습니다', port: 5485, https: 8468, needs: [], group: '외출·모임' },
  { id: 'reminders', name: '미리 알림', what: '맥의 미리 알림에 남은 할 일을 보고 완료합니다', port: 5495, https: 8469, needs: ['mac'], group: '장보기·집안일' },
  { id: 'ai-board', name: 'AI 작업 현황', what: '내 컴퓨터의 Claude Code 작업이 답을 기다리는지 봅니다', port: 5515, https: 8470, needs: ['claude'], group: '강의·회의' },
  { id: 'daily-brief', name: '오늘 브리핑', what: '날씨, 일정, 할 일, AI 작업, 뉴스 한 줄을 한 화면에서 봅니다', port: 5525, https: 8471, needs: [], group: '외출·모임' },
  { id: 'daily-recap', name: '하루 정리', what: '오늘 지난 일정, 끝낸 일, 회의, 쓴 돈을 모아 봅니다', port: 5535, https: 8472, needs: [], group: '외출·모임' },
  { id: 'music-remote', name: '음악 리모컨', what: '폰의 음악 파일을 틀고 안경과 반지로 넘깁니다', port: 5545, https: 8473, needs: [], group: '외출·모임' },
  { id: 'news-headlines', name: '오늘 뉴스', what: '주요 뉴스 제목을 안경에서 한 건씩 봅니다', port: 5555, https: 8474, needs: [], group: '외출·모임' },
]
/** 안내 화면의 포트. 이 컴퓨터에서만 열린다 */
export const HOME_PORT = 5400

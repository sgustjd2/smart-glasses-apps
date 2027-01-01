# 스마트 안경 앱 모음

Even Realities 스마트 안경에서 쓰는 앱을 한곳에서 관리합니다.
현재 G2를 기준으로 개발합니다. 새 기종이 나오면 앱별로 확인한 뒤 지원 기종에 추가합니다.

## 앱

| 앱 | 하는 일 | 지원 기종 | 상태 |
|---|---|---|---|
| [강의 프롬프터](lecture-prompter/) | 말하는 속도에 맞춰 강의 대본을 넘김 | G2 | 시뮬레이터 확인 완료 |
| [강의 타이머](lecture-timer/) | 남은 시간과 강의 진도를 표시 | G2 | 시뮬레이터 확인 완료 |
| [말하기 코치](speaking-coach/) | 강의 중 말이 평소보다 빨라지거나 오래 쉬지 않으면 알려 줌 | G2 | 시뮬레이터와 합성 음성으로만 확인 |
| [강의 반응판](lecture-feedback/) | 수강생이 폰으로 보낸 반응과 질문을 안경으로 봄. 강의 노트북에서 켜고 같은 와이파이로 접속 | G2 | 맥과 시뮬레이터에서 확인, 윈도우 미확인 |
| [발표 리모컨](slide-remote/) | 안경을 밀어 PDF나 윈도우 파워포인트 슬라이드를 넘기고 노트와 남은 시간을 봄. 노트북에서 켜고 같은 와이파이로 접속 | G2 | PDF는 맥과 시뮬레이터에서 확인, 윈도우와 실제 파워포인트 미확인 |
| [내 말 통역](speak-abroad/) | 저장된 일본어·영어 문장을 한글 발음으로 보거나 폰이 읽어 줌 | G2 | 시뮬레이터 확인 완료 |
| [요리 도우미](cooking-guide/) | 붙여넣은 한국어 레시피를 한 단계씩 보고, 적힌 시간을 눌러서 타이머로 켬 | G2 | 시뮬레이터 확인 완료 |
| [장보기 계산](shopping-list/) | 상품과 가격을 폰에 적거나 안경에 말하면(시험 기능) 합계를 보여 줌 | G2 | 시뮬레이터 확인 완료, 음성은 합성 음성으로만 확인 |
| [여행 일정](trip-plan/) | 붙여넣은 한국어 여행 일정에서 지금 할 일과 다음 일정을 시간에 맞춰 보여 줌 | G2 | 시뮬레이터 확인 완료 |
| [다음 일정](next-event/) | 내 캘린더의 다음 일정까지 남은 시간과 장소, 메모를 보여 줌 | G2 | 시뮬레이터 확인, 개인 캘린더 미확인 |
| [지하철 도착](subway-arrival/) | 가까운 지하철역의 다음 열차를 보여 줌 | G2 | 시뮬레이터 확인 |
| [불빛 동굴](cave-light/) | 반지로 길을 골라 불빛이 다하기 전에 동굴을 빠져나오는 게임 | G2 | 시뮬레이터 |
| [순간 표시](moment-mark/) | 반지를 눌러 질문·중요한 순간의 시각을 남김 | G2 | 시뮬레이터로만 확인 |
| [걷기·달리기](walk-run/) | 걷거나 달린 거리, 시간, 1km 속도를 잼 | G2 | 시뮬레이터, 가짜 위치로만 확인 |
| [질문 자막](caption/) | 누르고 들은 말을 안경에 글로 띄움. Apple 칩이 들어간 맥 필요 | G2 | 시뮬레이터와 합성 음성으로만 확인 |
| [출근길](commute/) | 가까운 지하철과 버스를 한 화면에서 보여 줌. 각자 받은 무료 인증키 필요 | G2 | 가상 데이터로만 확인 |
| [자전거 대여소](bike-station/) | 가까운 따릉이 대여소의 자전거 수를 보여 줌 | G2 | 시뮬레이터 확인 |
| [비 알림](rain-alert/) | 앞으로 12시간 안에 비나 눈이 오는지 보여 줌 | G2 | 시뮬레이터, 아이폰 확인 |
| [환율 보기](exchange-rate/) | 현지 금액이 원화로 얼마인지 보여 줌 | G2 | 시뮬레이터 확인 |
| [운동 타이머](workout-timer/) | 운동과 휴식의 남은 시간을 보여 줌 | G2 | 시뮬레이터 확인 |
| [주변 찾기](nearby-places/) | 가까운 편의점, 화장실, 카페, 약국의 방향과 거리를 보여 줌 | G2 | 시뮬레이터 확인 |
| [미리 알림](reminders/) | 맥의 미리 알림에 남은 할 일을 보고 완료함 (맥 전용) | G2 | 시뮬레이터, 맥에서 읽기·완료 확인 |
| [AI 작업 현황](ai-board/) | 내 컴퓨터의 Claude Code 작업이 답을 기다리는지 보여 줌 | G2 | 시뮬레이터, 맥에서 목록 확인 |
| [오늘 브리핑](daily-brief/) | 날씨와 먼지, 다음 일정, 할 일, AI 작업, 뉴스 한 줄을 모아 보여 줌 | G2 | 시뮬레이터 |
| [하루 정리](daily-recap/) | 오늘 지난 일정, 끝낸 일, 회의, 쓴 돈을 모아 보여 줌 | G2 | 시뮬레이터 |
| [음악 리모컨](music-remote/) | 폰의 음악 파일을 틀고 가사를 맞춰 보여 주며 반지로 넘김 | G2 | 시뮬레이터 |
| [오늘 뉴스](news-headlines/) | 주요 뉴스 제목을 한 건씩 크게 보여 줌 | G2 | 시뮬레이터, 아이폰 |
| [챙길 것 확인](checklist/) | 장볼 것이나 출장 짐을 폰에 정리해 두고 하나씩 보며 챙김으로 표시. 가격을 적으면 담은 금액과 예산도 보여 줌 | G2 | 시뮬레이터 확인 완료 |
| [따라 부르기](sing-along/) | 콘서트에서 부를 노래의 가사를 폰에 넣어 두고 한 소절씩 봄. 미리 맞춘 박자로 저절로 넘길 수도 있음 | G2 | 시뮬레이터 확인 완료 |
| [오늘의 단어](daily-words/) | 일본어와 영어 단어를 하나씩 외움. 단어는 내 컴퓨터의 AI가 만듦 | G2 | 시뮬레이터 확인 완료 |
| [회의 정리](meeting-notes/) | 회의를 녹음하고 내 컴퓨터가 정한 것과 할 일을 요약. Apple 칩이 들어간 맥 필요 | G2 | 시뮬레이터와 합성 음성으로만 확인 |
| [택배 위치](parcel-track/) | 아이폰 단축어가 넘긴 택배 문자를 읽어 오는 택배를 보여 줌 | G2 | 시험 문자로만 확인 |
| [더치페이 계산](split-bill/) | 카드 승인 문자의 금액을 사람 수로 나눔 | G2 | 시험 문자로만 확인 |
| [버스 도착](bus-arrival/) | 지금 있는 곳에서 가까운 서울 정류장의 버스 도착 시간을 크게 보여 줌. 각자 받은 무료 인증키 필요 | G2 | 가상 데이터로만 확인 |
| [방송 채팅](live-chat/) | 내 유튜브 생방송의 채팅을 봄. 각자 받은 무료 키 필요 | G2 | 가상 방송으로만 확인 |
| [전시관 안내](exhibit-guide/) | 붙여넣은 전시 설명을 평면도 약도와 함께 봄 | G2 | 시뮬레이터 확인 완료 |
| [에이전트 허브](agent-hub/) | 내 컴퓨터의 AI 에이전트(Hermes, Claude Code, Codex 등)에게 안경·폰·컴퓨터에서 일을 맡기고 답을 봄. 직접 서버를 운영하는 개발자용 | G2 | 맥과 시뮬레이터에서 확인, 윈도우 미확인 |
| [가전 리모컨](home-appliances/) | LG 가전의 상태를 보고 일부를 켜고 끔. 직접 서버를 운영하는 개발자용이며 개인 용도로만 사용 | G2 | 가상 데이터로만 확인 |

실제 안경에서는 아직 확인하지 않았습니다.

### 개발 중인 기능

- [강의안 불러오기](lecture-import/): 노션 강의안을 타이머의 구간과 프롬프터의 대본으로 바꿉니다. 아직 두 앱에 넣지 않았고, 지금은 개발자가 컴퓨터에서 시험해 볼 수 있습니다. 가상 데이터로만 확인했습니다.

## 설치

### 개발자가 아닌 분

지금은 초대받은 분만 설치할 수 있는 비공개 베타입니다. 컴퓨터 없이 폰의 Even 앱에서 설치합니다.
설치 순서와 사용법은 [강의 프롬프터](lecture-prompter/store/guide.md), [강의 타이머](lecture-timer/store/guide.md), [내 말 통역](speak-abroad/store/guide.md), [요리 도우미](cooking-guide/store/guide.md), [장보기 계산](shopping-list/store/guide.md), [여행 일정](trip-plan/store/guide.md), [챙길 것 확인](checklist/store/guide.md), [따라 부르기](sing-along/store/guide.md), [전시관 안내](exhibit-guide/store/guide.md), [말하기 코치](speaking-coach/store/guide.md) 사용법에 있습니다.

강의 반응판은 설치하지 않고 노트북에서 켭니다. [강의 반응판 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/lecture-feedback-v0.2.0)을 받아 [강의 당일 순서](lecture-feedback/README.md#강의-당일-순서)를 따라 하세요. 노트북에 Node.js가 필요합니다.

발표 리모컨도 노트북에서 켭니다. [발표 리모컨 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/slide-remote-v0.2.0)을 받아 [사용법](slide-remote/README.md#처음-한-번)을 따라 하세요. 노트북에 Node.js가 필요합니다.

오늘의 단어, 회의 정리, 택배 위치, 더치페이 계산, 버스 도착, 방송 채팅, 전시관 안내, 말하기 코치, 다음 일정, 지하철 도착, 자전거 대여소, 비 알림, 환율 보기, 운동 타이머, 걷기·달리기, 순간 표시, 주변 찾기, 미리 알림(맥 전용), AI 작업 현황, 오늘 브리핑, 하루 정리, 음악 리모컨, 오늘 뉴스는 각자 자기 컴퓨터에서 켭니다. [내 안경 앱 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/home-kit-v0.31.0)을 받아 [사용법](home-kit/README.md)을 따라 하세요. 위의 강의 타이머 같은 앱 8개도 함께 들어 있습니다. 컴퓨터에 Node.js와 Tailscale이 필요합니다.

### 개발자

강의 프롬프터, 강의 타이머, 내 말 통역, 요리 도우미, 장보기 계산, 여행 일정, 챙길 것 확인, 따라 부르기, 전시관 안내, 말하기 코치의 `.ehpk` 파일은 [Releases](https://github.com/sgustjd2/smart-glasses-apps/releases)에 있습니다. Even Hub 개발자 계정으로 올려 자기 안경에서 시험할 때 씁니다. 폰에 바로 설치하는 파일이 아닙니다.

- [강의 프롬프터 0.2.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/lecture-prompter-v0.2.0): 실제 안경과 반지에서는 확인하지 않았습니다.
- [내 말 통역 0.1.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/speak-abroad-v0.1.0): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다.
- [강의 타이머 0.3.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/lecture-timer-v0.3.0): 실제 안경과 반지에서는 확인하지 않았습니다.
- [전시관 안내 0.1.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/exhibit-guide-v0.1.0): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다.
- [말하기 코치 0.1.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/speaking-coach-v0.1.0): 실제 목소리, 안경, 반지, 아이폰에서는 확인하지 않았습니다. 합성 음성으로만 확인했습니다.
- [요리 도우미 0.1.1 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/cooking-guide-v0.1.1): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다. 폰이 잠기면 타이머 알림이 안 뜰 수 있으니 다른 타이머를 함께 쓰세요.
- [장보기 계산 0.1.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/shopping-list-v0.1.0): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다. 말한 금액을 잘못 알아들을 수 있으니 확인하고 담으세요.
- [여행 일정 0.1.1 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/trip-plan-v0.1.1): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다. 출발 알림이 없으니 비행기와 기차 시간은 폰 알람을 함께 쓰세요.
- [챙길 것 확인 0.2.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/checklist-v0.2.0): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다.
- [따라 부르기 0.1.0 시험판](https://github.com/sgustjd2/smart-glasses-apps/releases/tag/sing-along-v0.1.0): 실제 안경, 반지, 아이폰에서는 확인하지 않았습니다. 폰이 잠기면 저절로 넘기기가 멈출 수 있습니다. 가사는 들어 있지 않습니다.

## 직접 실행하기

Node.js가 필요합니다. 앱 폴더마다 따로 설치하고 실행합니다.

```bash
cd lecture-timer
npm install
npm run dev
```

## 폴더 규칙

- 앱 하나에 폴더 하나를 씁니다. 폴더와 앱 이름에 기종 이름을 넣지 않습니다.
- 앱마다 `README.md`에 사용법과 지원 기종을 적습니다.
- 화면 크기처럼 기종에 따라 달라지는 값은 앱 안의 한 파일에 모읍니다.
- 모든 앱은 안경 터치와 R1 반지로 똑같이 조작할 수 있게 만듭니다. 반지가 없어도 모든 기능을 쓸 수 있어야 합니다.
- 릴리스 태그는 `앱폴더-v버전`으로 붙입니다. 예: `lecture-timer-v0.1.0`

## 라이선스

[MIT](LICENSE). 외부 코드는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 적었습니다.

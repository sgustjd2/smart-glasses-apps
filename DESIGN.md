# DESIGN: 안경 앱의 폰 화면

폰 화면 작업 전에 읽는다. 값의 원본은 `tokens.css`이고, 이 문서는 결정과 이유를 적는다. `app-gallery`는 자기 `DESIGN.md`를 따른다.

- 서비스와 사용자: Even G2 안경 앱의 폰 화면. 안경에 보이는 것을 손에서 확인하고 고르고 고친다.
- 인상: 조용하고 또렷하다. 피할 인상: 장식이 많은 대시보드.
- 토큰: 앱마다 `src/tokens.css`. 공통 부품: `src/components.css`. 두 파일은 **모든 앱에서 바이트 단위로 같다**. 고치면 모든 앱에 다시 복사하고 `cmp`로 확인한다.
- 배치: 앱마다 `src/style.css`. 두 파일을 `@import`하고 배치만 쓴다.
- 폰트: 기기 글꼴(`--font`). 외부 폰트와 CDN을 부르지 않는다.
- 색 모드: 안경 앱 폰 화면은 어두운 색만 쓴다. 컴퓨터나 폰 브라우저에서 여는 화면(agent-hub, 수강생·강의실·강사 화면, slide-remote 노트북 화면, home-kit 안내 화면)은 `theme.css`가 밝은 모드의 색 토큰만 덮는다. `theme.css`는 있는 곳끼리 바이트 단위로 같다.
- `home-kit/local`의 안내 화면은 같은 `tokens.css`, `components.css`, `theme.css`를 복사해 두고 배치는 `page.css`에 쓴다.
- 아이콘: 없음. 글자로 뜻을 전한다. 이모지와 기호 글자를 장식으로 쓰지 않는다. 접기 표시는 브라우저 기본 마커를 쓴다.
- 레퍼런스: 외부 사이트 조사는 하지 않았다. 사용자가 본 시안을 따른다.

## 화면 구성 (위에서부터)

1. 머리(`.topbar`): 앱 이름, 오른쪽에 기준 시각 같은 짧은 상태. 새로 받기 버튼이 있으면 여기 `btn btn-text`.
2. 핵심 판 하나(`section.panel`): 가장 중요한 값을 크게(`.hero-num`). 안경과 같은 내용. 받는 중, 오류, 확인 묻기 같은 안내도 여기.
3. 목록: 묶음마다 `h2.section-title`과 `ul.panel.list`. 판 안에 판을 넣지 않는다.
4. 입력과 버튼: 44px 이상.
5. `details.fold` "조작법과 안내". 출처 표시는 접지 않고 맨 아래에 둔다.

## 결정

| 항목 | 결정 | 이유 |
| --- | --- | --- |
| 브랜드 색 | 핵심 버튼, 선택 상태, 링크, 포커스 | 큰 숫자까지 칠하면 누를 것이 흐려진다 |
| 큰 숫자 | `--text`, `--fs-hero`(52). 자릿수가 많으면 `.long`(36), 그래도 넘치면 `.title`(20) | 색이 아니라 크기로 세운다 |
| 하나 고르기 | 이름이 긴 목록은 줄 전체를 누르고(`button.pick`) 고른 줄은 `aria-current`로 바탕을 칠한다. 칩은 역, 언어, 맞출 단위처럼 짧은 선택지에만 쓴다 | 같은 일은 같은 모양 |
| 줄의 고치기, 삭제, 빼기 | 오른쪽(`.tools`), `btn-text`. 한 번 더 묻는 상태는 `btn-danger` | 손이 가는 자리를 하나로 |
| 채운 버튼 | 화면당 하나(`btn-primary`). 보기 위주 화면은 없어도 된다 | 다음 행동이 하나로 보인다 |
| 고른 칩 | 흰 바탕에 어두운 글자 | 시안과 같다 |
| 안경에서 고른 줄 | `aria-current="true"`, `--brand-weak` 바탕 | 선택 상태 |
| 묶는 방식 | 테두리 없는 채운 판(`--bg-subtle`) 안에서 선으로 나눈다 | 시안과 같다 |
| 입력 | 시안의 채움에 `--line-strong` 테두리를 더한다 | 채움만으로는 경계가 안 보인다(3:1) |
| 시각 표기 | `HH:MM 기준` | 앱마다 같게 |
| 오류·주의 | `--danger`, `--warning` 글자. 비어 있으면 자리를 차지하지 않는다 | |
| 움직임 | 버튼을 누를 때 0.97만. 줄이기 설정이면 끈다 | 1초마다 다시 그리는 화면이라 전환을 넣지 않는다 |
| 다시 그리기 | 보이는 글이 바뀔 때만 DOM을 바꾼다 | 포커스와 누르던 버튼을 잃지 않는다 |

## 부품과 마크업

```html
<p id="loading" class="loading">불러오는 중입니다. Even 앱에서 열어야 합니다.</p>
<main id="app" class="screen" hidden>
  <header class="topbar"><h1>앱 이름</h1><div class="topbar-end"><span class="sub num">10:22 기준</span></div></header>
  <section class="panel"><span class="hero-num">4<small>분</small></span></section>
  <h2 class="section-title">묶음</h2>
  <ul class="panel list">
    <li class="item"><div class="item-main"><div>제목</div><div class="sub">설명</div></div><button class="btn">행동</button></li>
  </ul>
  <form><h2 class="section-title"><label for="q">넣기</label></h2>
    <div class="input-row"><input id="q" class="input"><button class="btn btn-primary">찾기</button></div></form>
  <details class="fold"><summary>조작법과 안내</summary>
    <h2 class="section-title">안경 조작</h2><dl class="facts"><dt>누르기</dt><dd>새로 고침</dd></dl>
    <p class="note">안내</p></details>
  <p class="note">자료: 출처.</p>
</main>
```

| 부품 | 쓰임 |
| --- | --- |
| `.btn`, `.btn-primary`, `.btn-text`, `.btn-danger`, `.btn-block` | 버튼 |
| `.chips` > `.btn.chip[aria-pressed]`, `label.btn.chip` > 라디오 | 짧은 선택지 가운데 하나 고르기 |
| `li.item.stack[aria-current]` > `button.pick` + `.tools` | 목록에서 하나 고르기와 그 줄의 동작 |
| `.count-row` | 큰 수와 옆의 설명 |
| `.field`, `.field-label`, `.input`(textarea, select, file 포함), `.input-row` | 입력 |
| `.check` | 체크박스, 라디오 한 줄 |
| `ol.steps` | 순서가 뜻인 목록(번호 표시). `fieldset`과 `legend`는 기본 테두리를 지웠다 |
| `.badge` | 급행, 막차처럼 값에 붙는 말 |
| `.title`, `.sub`, `.note`, `.danger`, `.warning`, `.num` | 글 |
| `.status`, `.error` | 나중에 채워지는 안내(`role="status"`) |
| `.facts`, `.table-wrap` > `.table` | 이름과 값, 표 |

## 화면 목록

| 화면 | 하려는 일 | 우선순위 1~4위 | 핵심 버튼 |
| --- | --- | --- | --- |
| subway-arrival | 다음 열차가 몇 분 뒤인지 본다 | 남은 시간, 역 고르기, 역 추가, 내 역 지우기 | 찾기 |
| reminders | 남은 할 일을 보고 완료한다 | 남은 수와 지난 일, 안경 안내, 목록별 할 일, 조작법 | 없음(완료를 한 번 누르면 "한 번 더"만 채운다) |
| bike-station | 대여소에 자전거가 몇 대 남았는지 본다 | 남은 대수, 가까운 대여소, 내 대여소, 대여소 추가 | 찾기 |
| bus-arrival | 버스가 몇 분 뒤인지 본다(정류장 찾기, 고치기 화면 포함) | 남은 시간, 가까운 정류장, 내 정류장, 조작법 | 정류장 추가 / 찾기 / 저장 |
| next-event | 다음 일정까지 남은 시간을 본다 | 남은 시간과 메모, 다른 일정, 캘린더 연결, 조작법 | 연결(연결한 뒤에는 없음) |
| daily-brief | 오늘 볼 것을 한 번에 본다 | 다음 일정, 할 일과 AI, 날씨, 조작법 | 없음 |
| rain-alert | 비가 언제 오는지 본다 | 비가 시작하는 시각, 기온과 강수 확률, 시간별 예보, 조작법 | 없음 |
| exchange-rate | 현지 금액이 원화로 얼마인지 본다 | 원화 금액, 볼 통화, 금액표, 조작법 | 없음 |
| nearby-places | 가장 가까운 곳이 어디인지 본다 | 거리와 방향, 찾는 곳, 가까운 곳 목록, 조작법 | 없음 |
| parcel-track | 택배가 어디 있는지 본다 | 고른 택배의 상태, 택배 목록, 문자 받기 설정, 조작법 | 없음 |
| split-bill | 한 사람이 낼 금액을 정해 보낸다 | 한 사람 금액, 금액과 인원, 보낼 글, 설정 | 카톡에 보낼 글 복사 |
| trip-plan | 지금 일정을 본다(붙여넣기, 고치기 화면 포함) | 지금 일정 시각, 내 여행, 알람 주의, 조작법 | 일정 붙여넣기 / 저장 |
| shopping-list | 상품을 담고 합계를 본다 | 합계, 상품 입력, 담은 것, 음성 담기 | 담기 |
| checklist | 챙길 것을 표시한다(목록 고치기 화면 포함) | 남은 수와 금액, 챙길 것, 내 목록, 조작법 | 새 목록 만들기 / 저장 |
| cooking-guide | 조리 단계와 타이머를 본다(레시피 붙여넣기 화면 포함) | 지금 단계, 타이머, 내 레시피, 불 조리 주의 | 레시피 붙여넣기 / 저장 |
| workout-timer | 남은 시간을 보고 운동을 멈추거나 잇는다 | 남은 시간, 시작과 멈춤, 운동 고르기, 조작법 | 시작(일시정지, 계속) |
| sing-along | 부를 노래를 정하고 가사를 넣는다(고치기, 박자 화면 포함) | 지금 소절, 부를 순서, 노래 넣기, 조작법 | 노래 넣기 / 저장 / 이 소절이 시작될 때 누르기 |
| exhibit-guide | 전시 설명을 보고 자리를 찍는다(글, 지도 화면 포함) | 지금 전시, 글 붙여넣기, 전시 목록, 조작법 | 전시 글 붙여넣기(고치기) / 저장 / 완료 |
| daily-words | 단어를 보고 언어를 고른다 | 남은 단어와 지금 단어, 배울 언어, 배운 단어, 조작법 | 없음 |
| ai-board | 답이 필요한 작업이 있는지 본다 | 답 필요 수, 작업 목록, 새로 받기, 조작법 | 없음 |
| agent-hub | 에이전트에게 묻고 답을 읽는다(대화 배치, 안경 연결 화면 포함) | 대화, 물어볼 것, 맡길 에이전트, 안경 연결 | 보내기 |
| lecture-timer | 남은 시간을 보고 강의 구간을 정한다 | 남은 시간, 구간 목록, 추가와 붙여넣기, 조작법 | 없음(붙여넣기 화면은 이 구간으로 바꾸기) |
| lecture-prompter | 대본을 넣어 안경에 보낸다 | 진행 상태, 대본, 넘기는 방법, 조작법 | 안경에 보내기 |
| lecture-feedback | 수강생 반응과 질문을 본다(수강생·강의실·강사 화면 포함) | 반응 수, 질문, 초대 QR, 방 닫기 | 강의방 열기 / 질문 보내기 / QR 보이기 |
| lecture-import | 노션 강의안을 골라 저장한다(견본) | 지금 단계, 강의안 내용, 확인할 점, 다른 동작 | 단계마다 하나 |
| slide-remote | 슬라이드 번호와 노트를 본다(노트북 화면 포함) | 쪽 번호, 남은 시간, 노트, 조작법 | 없음(노트북: 발표 시작, QR 보이기) |
| speak-abroad | 옮긴 말을 확인하고 문장을 고른다 | 소리 시험, 안경 화면, 대화, 저장된 문장 | 소리 시험 |
| speaking-coach | 듣기를 켜고 지난 강의를 본다 | 안경 화면, 지난 강의, 기록 지우기, 조작법 | 듣기 시작 |
| meeting-notes | 회의를 시작하고 요약을 본다 | 진행 상태, 녹음 동의, 안건, 지난 회의 | 회의 시작 / 회의 끝내기 / 복사 |
| live-chat | 방송 채팅을 본다 | 채팅, 채널 이름, 저장, 조작법 | 저장 |
| home-appliances | 서버에 연결한다 | 서버 주소, 비밀값, 연결 결과 | 저장하고 연결 확인 |
| home-kit 안내 화면(컴퓨터 브라우저) | 쓸 앱을 폰에 연결한다 | 준비 상태, 분류, 앱과 연결 버튼, QR | 없음(앱마다 같은 외곽선 버튼) |

# Even Hub 안경 앱 작업 지침

이 저장소는 Even Realities G2용 Even Hub 앱이다. 폰의 Even 앱 안 WebView에서 도는 웹앱이고, 안경은 화면과 입력만 맡는다.

## 먼저
- 공식 문서 https://hub.evenrealities.com/docs 를 읽는다. 이 파일과 다르면 공식 문서를 따른다.
- 명령: `npm ci`, `npm test`, `npm run build`, `npm run dev`와 `npm run simulate`(터미널 두 개), `npm run capture`.

## 지킬 것
- `await waitForEvenAppBridge()` 전에는 SDK를 부르지 않는다.
- 화면은 576×288, 녹색 단색이다. 글은 짧게 쓰고 이모지는 쓰지 않는다(안경에서 빠진다).
- 페이지마다 `isEventCapture: 1` 상자는 정확히 하나다.
- 첫 화면의 두 번 누르기는 `shutDownPageContainer(1)`이다. 아니면 심사에서 거절된다.
- 글 제한은 바이트 기준이다(한글 1자 = 3바이트). 상자 하나에 999바이트까지.
- 조작은 누르기, 두 번 누르기, 위로 밀기, 아래로 밀기뿐이다.
- API 키를 앱에 넣지 않는다. 빌드 결과는 누구나 열어 볼 수 있다.
- 외부 주소를 부르면 `app.json`의 `permissions`에 `network` whitelist를 적는다.
- `app.json`의 `name`은 20자 이하이고 "Even"을 넣지 않는다. `package_id`는 소문자 점 표기만 된다.
- 시뮬레이터에서 확인한 것만 확인했다고 한다. 실제 안경은 사람이 확인한다.

## Even 앱 모음에 올릴 자료: store.json
앱을 바꾸면 `store.json`도 맞춘다. 사이트의 "앱 올리기"에 `store.json`과 `glasses.png`를 넣으면 칸이 채워진다.
- `name` 30자, `summary` 60자, `version`은 0.1.0 형식.
- `category`: 강의·회의, 여행·외국어, 장보기·집안일, 외출·모임, 일정·업무, 교통·날씨, 건강·운동, 공부·독서, 놀이·취미, 개발·AI, 접근성·도움, 기타 중 하나.
- `screen.text`: `glasses.png`에 보이는 글 그대로.
- `usage` 12줄까지, `checked` 10줄까지, `privacy` 6줄까지, `changes` 6줄까지.
- `installs[].kind`: `hub`, `beta`, `kit`, `laptop`, `self`, `qr`. `kit`·`laptop`의 `url`은 내 저장소의 releases 주소, `qr`의 `url`은 `https://YOUR_ID.github.io/`로 시작.
- 코드에서 확인되지 않는 것은 지어내지 말고 `확인 필요`라고 적는다. 이 말이나 `YOUR_REPO`가 남아 있으면 사이트가 보내기를 막는다.
- 토큰, 비밀번호, 이름, 주소 같은 개인정보는 어떤 파일에도 넣지 않는다.

## 묻고 할 것
커밋, push, 릴리스, `evenhub` 업로드는 실행하기 전에 사용자에게 묻는다.

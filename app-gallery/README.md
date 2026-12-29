# Even 앱 모음

스마트 안경 앱을 찾고, 설치하고, 내가 만든 앱도 올리는 스토어입니다.

**https://store.onglass.workers.dev 에서 열리는 시험판입니다.** 앱 31개가 들어 있고 검색, 분류, 설치 방법, 닉네임·비밀번호 로그인(앱을 올릴 때만 GitHub 연결), 즐겨찾기, 순위, 리뷰, 의견 보내기, 앱 올리기와 승인, 신고, 회원 관리를 쓸 수 있습니다. 실제 폰과 아이폰 Safari는 확인하지 않았습니다.

## 열어 보기

```bash
npm install
npm run dev
```

브라우저에서 http://127.0.0.1:5503 을 엽니다. `localhost`로 열면 시험 로그인이 나오지 않습니다. 패스키를 써 보려면 반대로 http://localhost:5503 으로 엽니다(IP 주소에서는 패스키가 되지 않습니다).

## 써 보기

1. "시험 계정으로 로그인"을 누르고 "앱 올리기"에서 양식을 채워 보냅니다. 주소는 `https://github.com/test-maker/…`로 적습니다.
2. 로그아웃하고 "시험 관리자로 로그인"을 누른 뒤 "사이트 관리"에서 승인하거나 돌려보냅니다.
3. 승인하면 첫 화면에 나옵니다.
4. 시험 계정으로 앱 화면에서 리뷰를 쓰고 "의견"에서 의견을 보냅니다.
5. "사이트 관리"의 탭에서 초대 요청을 처리하고, 의견에 답하고, 신고를 처리하고, 회원을 정지하거나 풀고, 관리 기록을 봅니다.

시험으로 넣은 내용은 이 폴더의 `.wrangler`에만 저장됩니다. 지우면 처음 상태가 됩니다.

## 초대 요청 처리

1. "사이트 관리" → "초대 요청"에서 앱별 이메일을 봅니다.
2. Even Hub에서 그 앱의 비공개 베타에 초대합니다.
3. "초대 보냈음"을 누릅니다. 이메일이 지워집니다.

지운 이메일도 내려받은 DB 백업 파일과 D1의 복원 기록(Time Travel, 무료 요금제 7일)에는 남을 수 있습니다. 백업 파일은 필요 없어지면 지웁니다.

## 앱 설명 고치기

처음부터 있는 앱 31개의 설명은 `src/apps.ts`에 모여 있습니다. 적을 수 있는 항목은 `src/types.ts`에 있습니다.

- 앱의 새 버전을 배포하면 `version`, `updated`의 날짜, 설명, 그림을 함께 고칩니다. 버전이 다르면 `npm test`가 알려 줍니다.
- 그림은 `public/images/<앱>-glasses.png`와 `<앱>-phone.png`입니다. 안경 그림을 바꾸면 `src/screens.ts`의 글과 자르는 위치도 고칩니다.
- `qr`에는 실제로 올려 둔 주소만 적습니다.

## 인터넷에 반영하기

```bash
npx wrangler d1 export DB --remote --output ~/glass-store-backup.sql
npx wrangler d1 migrations apply DB --remote
npm run build && npx wrangler deploy
```

내보낸 파일에는 회원 정보가 있으니 저장소에 넣지 않습니다.

## 개발

```bash
npm test
npm run build
```

화면 설계는 [DESIGN.md](DESIGN.md)에 있습니다.

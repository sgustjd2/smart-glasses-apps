# 내 안경 앱 (시작 템플릿)

누를 때마다 숫자가 늘어나는 작은 앱입니다. 이것을 고쳐 내 앱을 만듭니다. Node.js 24 이상이 필요합니다.

## 시뮬레이터에서 켜기
1. `npm ci`
2. 터미널 하나에서 `npm run dev`
3. 다른 터미널에서 `npm run simulate`
4. 화면을 저장하려면 `npm run capture` (glasses.png가 생깁니다)

## 내 앱으로 바꾸기
이 폴더에서 `claude`, `codex`, `agy` 중 하나를 켜고 "AGENTS.md를 읽고 …를 만들어 줘"라고 말합니다.
`app.json`의 `package_id`, `name`과 `LICENSE`의 이름도 바꿉니다.

## QR 주소 만들기 (GitHub Pages)
1. GitHub에 **공개** 저장소를 만듭니다(무료 계정은 공개 저장소만 Pages를 씁니다). 올린 파일은 누구나 볼 수 있습니다.
2. `git init -b main`, 커밋한 뒤 그 저장소에 push합니다.
3. 저장소 Settings → Pages → Source를 "GitHub Actions"로 바꿉니다.
4. Actions 탭에서 pages → Run workflow를 누릅니다. 그 뒤로는 main에 push할 때마다 배포됩니다. 주소는 `https://내아이디.github.io/저장소이름/`입니다.
5. `npx evenhub qr --url https://내아이디.github.io/저장소이름/`로 QR을 만듭니다.
6. 이 주소와 저장소 이름을 `store.json`의 `url`, `source`에 적습니다.

QR로 열면 폰 Even 앱의 개발자 모드가 필요하고, 화면을 잠그면 꺼질 수 있습니다.

## 설치 파일 만들기
`npm run pack`은 `my-g2-app.ehpk`를 만듭니다. Even 개발자 포털에 올릴 때 씁니다.

## Even 앱 모음에 올리기
https://store.onglass.workers.dev/submit 에서 `store.json`과 `glasses.png`를 넣습니다.

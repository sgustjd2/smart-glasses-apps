# 강의 프롬프터

강의 대본을 안경에 띄우고, 말하는 위치에 맞춰 자동으로 넘기는 앱입니다.

| 항목 | 내용 |
|---|---|
| 지원 기종 | Even Realities G2 |
| 실제 안경 확인 | 안 함. 시뮬레이터에서만 확인했습니다 |
| 필요한 것 | Even 앱 2.2.10 이상, 처음 한 번 모델 132MB 받기 |

## 하는 일

- 한국어 음성을 폰 안에서 인식해 대본에서 읽는 위치를 찾습니다. 소리와 대본은 밖으로 보내지 않습니다.
- 대본에 없는 말을 하면 멈추고, 건너뛰거나 되돌아가면 다시 찾습니다.
- 음성 모델이 없거나 마이크가 끊기면 고정 속도로 넘깁니다.
- 읽던 위치를 저장해 앱을 다시 열어도 이어 갑니다.

처음 쓰는 분은 [사용법 안내](store/guide.md)를 보세요.

## 사용법

1. 폰 화면에 대본을 붙여넣거나 파일을 엽니다. txt, md, pptx 발표자 노트, pdf를 읽습니다.
2. **안경에 보내기**를 누릅니다.
3. 처음이라면 **음성 모델 받기**를 누릅니다. Wi-Fi에서 받고, 끝날 때까지 화면을 켜 두세요.
4. 안경이나 반지를 눌러 시작합니다.

Notion 대본은 복사해 붙여넣거나 Markdown으로 내보낸 md 파일을 엽니다.

안경 터치와 R1 반지의 조작이 같습니다. 반지는 **실기 미확인**입니다.

| 안경 또는 반지 | 동작 |
|---|---|
| 누르기 | 시작, 멈춤 |
| 위아래로 밀기 | 세 줄씩 이동 |
| 두 번 누르기 | 종료 창 |

지금 읽을 줄만 밝고 나머지 줄은 어둡습니다. 읽어 나가면 밝은 줄이 한 줄씩 내려가고, 네 번째 줄 차례가 되면 그 줄이 맨 위로 올라갑니다.
안경은 초록색만 표시하므로 회색 대신 밝기를 낮춥니다.

민 직후 1.5초 안의 누르기는 무시합니다. 연속으로 밀 때 안경이 밀기를 누르기로 잘못 보고한다는 [사례](https://github.com/jarekbird/g2-tap-guard)가 있기 때문입니다. 이 값은 **실기 미확인**입니다.

대본 위에 `● 음성`이 보이면 말을 따라가는 중이고, `▶ 고정 속도`가 보이면 정한 속도로 넘기는 중입니다.
말소리가 8초쯤 들려도 인식되는 말이 없으면 고정 속도로 바뀌고, 다시 인식되면 말을 따라갑니다. 폰에서 직접 바꿀 수도 있습니다.

## 알려진 한계

- 높은 소리(5.5kHz 위)가 잘린 음성은 거의 인식하지 못합니다. 안경 마이크의 소리가 어떤지는 아직 모릅니다.
- 인식 시험은 macOS 합성 음성으로 했습니다. 사람 목소리와 강의실 소음에서는 확인하지 않았습니다.
- 아이폰의 속도와 메모리, 잠금 상태의 동작, 1시간 연속 사용을 확인하지 않았습니다. Mac에서는 메모리를 최대 684MB 썼습니다.
- pptx는 직접 만든 시험 파일로만 확인했습니다. 실제 PowerPoint 파일은 확인하지 않았습니다.
- 어두운 줄이 실제 안경에서 읽히는지는 **실기 미확인**입니다. 밝기는 `src/device.ts`의 `DIM`으로 바꿉니다.
- 그림으로 스캔한 PDF는 읽지 못합니다.

측정값은 [lab/RESULTS.md](lab/RESULTS.md)에 있습니다.

## 실행과 포장

Node.js가 필요합니다.

```bash
npm install
```

```bash
npm run dev
```

다른 터미널에서 시뮬레이터를 켭니다.

```bash
npm run simulate
```

```bash
npm test
```

```bash
npm run pack
```

`npm run pack`은 `lecture-prompter.ehpk`를 만듭니다.

## 코드 구성

| 파일 | 역할 |
|---|---|
| `src/device.ts` | 기종에 따라 달라지는 값 |
| `src/tracker.ts` | 인식된 말로 대본 위치 찾기 |
| `src/prompter.ts` | 재생, 밀기, 고정 속도 규칙 |
| `src/asr/` | 음성 모델 받기와 인식 |
| `src/import-script.ts`, `src/pdf.ts` | 파일에서 대본 꺼내기 |
| `src/rows.ts` | 밝은 줄 계산과 상자 갱신 순서 |
| `src/input.ts` | 안경 터치와 반지 이벤트를 동작으로 바꾸기 |
| `src/glasses.ts`, `src/main.ts` | 안경 화면과 폰 화면 연결 |
| `lab/` | 인식 측정 도구. 앱에는 들어가지 않습니다 |

## 음성 모델과 라이브러리

앱에 들어 있는 라이브러리의 라이선스 원문은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.

| 이름 | 출처 | 라이선스 |
|---|---|---|
| 한국어 음성 모델(int8) | [k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16), 커밋 `84fd2005` | Apache-2.0 |
| onnxruntime-web | [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime) | MIT |
| pdfjs-dist | [mozilla/pdf.js](https://github.com/mozilla/pdf.js) | Apache-2.0 |
| fflate | [101arrowz/fflate](https://github.com/101arrowz/fflate) | MIT |
| even_hub_sdk, pretext | Even Realities | MIT |

모델은 앱에 들어 있지 않습니다. 앱이 위 주소에서 받아 폰에 저장하고 SHA-256으로 확인합니다.

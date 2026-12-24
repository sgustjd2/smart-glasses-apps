// 강의방 서버 주소. 서버를 배포한 뒤 아래 주소와 app.json의 whitelist를 함께 바꾸고 다시 포장한다.
// 둘이 다르면 scripts/check-url.mjs가 포장을 막는다.

/** 강의 노트북이 내보내는 앱인지. local/build.ts가 이 이름(mode)으로 만든다 */
export const LAPTOP = import.meta.env.MODE === 'laptop'

/** 강사용. 노트북에서는 이 화면의 주소(/t/비밀 주소/)를 그대로 쓴다. 수강생에게 보이면 안 된다 */
export const SERVER_URL = import.meta.env.DEV
  ? `http://${location.hostname}:5224`
  : LAPTOP
    ? new URL('.', location.href).href.slice(0, -1)
    : 'https://lecture-feedback.example.com'

/** 수강생 QR과 강의실 화면에 쓰는 주소 */
export const STUDENT_URL = LAPTOP ? location.origin : SERVER_URL

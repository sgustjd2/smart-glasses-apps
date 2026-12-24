// 서버 실행. 비밀값은 환경변수로만 받고 출력하지 않는다.
import { createFakeFetch } from './fake.ts'
import { createHttp } from './http.ts'
import { createNotion } from './notion.ts'

const MIN_KEY_LENGTH = 32
// 가상 데이터에만 쓰는 연결 코드. 비밀이 아니다.
const FAKE_KEY = 'fake-key-for-local-practice-only'

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

const fake = process.argv.includes('--fake')
const { HOST: host = '127.0.0.1', NOTION_LECTURE_TOKEN: token } = process.env
const appKey = fake ? FAKE_KEY : process.env.LECTURE_IMPORT_KEY
const port = Number(process.env.PORT ?? 8795)

if (!appKey || appKey.length < MIN_KEY_LENGTH) stop(`LECTURE_IMPORT_KEY(연결 코드)가 없거나 ${MIN_KEY_LENGTH}자보다 짧습니다.`)
if (!fake && !token) stop('NOTION_LECTURE_TOKEN이 없습니다. 노션 없이 시험하려면 npm run server:fake를 쓰세요.')

const notion = createNotion(fake ? { token: 'fake', fetch: createFakeFetch() } : { token: token! })
createHttp(notion, appKey)
  .on('error', (error: NodeJS.ErrnoException) => stop(`서버를 열지 못했습니다: ${error.code}`))
  .listen(port, host, () => console.log(`강의안 서버 http://${host}:${port}${fake ? ` (가상 데이터, 연결 코드 ${FAKE_KEY})` : ''}`))

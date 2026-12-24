// 중계 서버 실행. 비밀값은 환경변수로만 받고 출력하지 않는다.
import { createFakeLg } from './fake.ts'
import { createHttp } from './http.ts'
import { createLg } from './lg.ts'
import { createService } from './service.ts'

const MIN_KEY_LENGTH = 32

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

const { LG_THINQ_PAT: token, APPLIANCE_APP_KEY: appKey, HOST: host = '127.0.0.1' } = process.env
const port = Number(process.env.PORT ?? 8791)
const country = process.env.LG_COUNTRY ?? 'KR'
const region = process.env.LG_REGION ?? 'kic'
const fake = process.argv.includes('--fake')

if (!appKey || appKey.length < MIN_KEY_LENGTH) stop(`APPLIANCE_APP_KEY가 없거나 ${MIN_KEY_LENGTH}자보다 짧습니다.`)
if (!fake && !token) stop('LG_THINQ_PAT가 없습니다. 토큰 없이 시험하려면 npm run server:fake를 쓰세요.')
if (!/^[A-Z]{2}$/.test(country)) stop('LG_COUNTRY는 KR처럼 대문자 두 글자여야 합니다.')
if (!['kic', 'aic', 'eic'].includes(region)) stop('LG_REGION은 kic, aic, eic 중 하나여야 합니다.')

const lg = fake ? createFakeLg() : createLg({ token: token!, country, region })
createHttp(createService(lg), appKey)
  .on('error', (error: NodeJS.ErrnoException) => stop(`서버를 열지 못했습니다: ${error.code}`))
  .listen(port, host, () => console.log(`중계 서버 http://${host}:${port}${fake ? ' (가상 데이터)' : ''}`))

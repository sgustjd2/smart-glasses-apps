// 앱을 모두 켜고 안내 화면을 연다. 모두 이 컴퓨터 안에서만 듣는다(127.0.0.1).
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import { createApi as boardApi, createBoard, watch } from '../../ai-board/local/api.ts'
import { createApp as boardApp } from '../../ai-board/local/server.ts'
import { createRelay } from '../../bus-arrival/local/relay.ts'
import { createApp as captionApp } from '../../caption/local/server.ts'
import { createApp as commuteApp, type Keys } from '../../commute/local/server.ts'
import { createApp as newsApp } from '../../news-headlines/local/server.ts'
import { createFeed as newsFeed } from '../../news-headlines/local/feed.ts'
import { createApp as recapApp, createReader as recapReader } from '../../daily-recap/local/server.ts'
import { createApp as briefApp } from '../../daily-brief/local/server.ts'
import { createApp as busApp } from '../../bus-arrival/local/server.ts'
import { createApi as wordsApi } from '../../daily-words/local/api.ts'
import { makeWords } from '../../daily-words/local/make.ts'
import { askOllama } from '../../daily-words/local/ollama.ts'
import { createApp as wordsApp } from '../../daily-words/local/server.ts'
import { createStore as wordsStore } from '../../daily-words/local/store.ts'
import { createApp as chatApp } from '../../live-chat/local/server.ts'
import { createYoutube } from '../../live-chat/local/youtube.ts'
import { createApi as meetingApi } from '../../meeting-notes/local/api.ts'
import { createApp as meetingApp } from '../../meeting-notes/local/server.ts'
import { transcribe } from '../../meeting-notes/local/speech.ts'
import { createStore as meetingStore } from '../../meeting-notes/local/store.ts'
import { summarize } from '../../meeting-notes/local/summary.ts'
import { createApp as talkApp, talkApi } from '../../speak-abroad/local/server.ts'
import { createSpeech } from '../../speak-abroad/local/speech.ts'
import { createApi as nextApi } from '../../next-event/local/api.ts'
import { createApp as nextApp } from '../../next-event/local/server.ts'
import { createSource } from '../../next-event/local/source.ts'
import { createApi as parcelApi } from '../../parcel-track/local/api.ts'
import { createApp as parcelApp } from '../../parcel-track/local/server.ts'
import { createStore as parcelStore } from '../../parcel-track/local/store.ts'
import { createRelay as subwayRelay } from '../../subway-arrival/local/relay.ts'
import { createApp as subwayApp } from '../../subway-arrival/local/server.ts'
import { createRelay as bikeRelay } from '../../bike-station/local/relay.ts'
import { createApp as bikeApp } from '../../bike-station/local/server.ts'
import { createRelay as rainRelay } from '../../rain-alert/local/relay.ts'
import { createApp as rainApp } from '../../rain-alert/local/server.ts'
import { createRelay as rateRelay } from '../../exchange-rate/local/relay.ts'
import { createApp as rateApp } from '../../exchange-rate/local/server.ts'
import { createApi as remindersApi } from '../../reminders/local/api.ts'
import { createApp as remindersApp } from '../../reminders/local/server.ts'
import { createApi as billApi } from '../../split-bill/local/api.ts'
import { createApp as billApp } from '../../split-bill/local/server.ts'
import { type App, APPS, HOME_PORT, keyOf } from './apps.ts'
import { createHome } from './home.ts'
import { checkNeeds } from './needs.ts'
import type { Row } from './page.ts'
import { connect, disconnect, look } from './tailscale.ts'

const WEB = join(import.meta.dirname, 'web')
const DATA = process.env.GLASSES_DATA ?? join(homedir(), '.even-g2')
/** 시험할 때 다른 포트에서 켠다 */
const SHIFT = Number(process.env.PORT_SHIFT ?? 0)
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }

/** 서버가 따로 필요 없는 앱의 화면 */
function plainApp(dir: string): Server {
  return createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]))
      const file = join(dir, path === sep ? 'index.html' : path)
      if (!file.startsWith(dir + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch { res.writeHead(404).end() }
  })
}
// 큰 음성 모델을 두 번 올리지 않도록 통역과 미리 알림이 하나를 나눠 쓴다.
const speech = createSpeech()
// '오늘 브리핑'은 다른 앱과 같은 것을 읽는다. 한쪽에서 바꾼 것이 바로 보이게 하나를 나눠 쓴다.
const reminders = remindersApi(undefined, Date.now, speech)
const board = createBoard()
const agents = boardApi(board)
let events: ReturnType<typeof nextApi> | undefined
const calendar = () => (events ??= nextApi(createSource({ file: join(DATA, 'calendar-url.txt'), fixed: process.env.CALENDAR_ICS_URL })))
// '출근길'은 두 도착 앱의 키를 같이 쓰고, 받은 정보도 나눠 써서 하루 요청 한도를 아낀다.
const busRelay = createRelay()
const trainRelay = subwayRelay()
const commuteKeys: Keys = {}
const make: Record<string, (dir: string) => Server> = {
  'caption': (dir) => captionApp(speech, dir),
  'commute': (dir) => commuteApp({ subway: trainRelay, bus: busRelay }, commuteKeys, dir),
  'ai-board': (dir) => { watch(board); return boardApp(agents, dir) },
  'daily-brief': (dir) => briefApp({ forecast: rainRelay(), events: (req, res) => calendar()(req, res), tasks: reminders, jobs: agents, news: newsFeed() }, dir),
  'daily-recap': (dir) => recapApp(recapReader({ data: DATA, calendarUrl: process.env.CALENDAR_ICS_URL }), dir),
  'news-headlines': (dir) => newsApp(newsFeed(), dir),
  'rain-alert': (dir) => rainApp(rainRelay(), dir),
  'reminders': (dir) => remindersApp(reminders, dir),
  'exchange-rate': (dir) => rateApp(rateRelay(), dir),
  'daily-words': (dir) => wordsApp(wordsApi(wordsStore(join(DATA, 'words.json'), (lang, turn, known) => makeWords(askOllama, lang, turn, known))), dir),
  'meeting-notes': (dir) => meetingApp(meetingApi(meetingStore(join(DATA, 'meetings'), { transcribe, summarize })), dir),
  'parcel-track': (dir) => parcelApp(parcelApi({ store: parcelStore(join(DATA, 'parcels.json')) }), dir),
  'split-bill': (dir) => billApp(billApi(join(DATA, 'payments.json')), dir),
  'speak-abroad': (dir) => talkApp(talkApi(speech), dir),
  'next-event': (dir) => nextApp(calendar(), dir),
}

const listen = (server: Server, port: number) => new Promise<string>((done) => {
  server.once('error', (e: NodeJS.ErrnoException) => done(e.code === 'EADDRINUSE' ? '이미 켜져 있거나 다른 프로그램이 같은 자리를 씁니다.' : '켜지 못했습니다.'))
  server.listen(port, '127.0.0.1', () => done(''))
})

const rows: Row[] = APPS.map((app) => ({ app: { ...app, port: app.port + SHIFT }, broken: '', keyed: false }))
async function open(row: Row, build: (dir: string) => Server) {
  try { row.broken = await listen(build(join(WEB, row.app.id)), row.app.port) } catch (error) { row.broken = `저장된 파일을 읽지 못했습니다. ${(error as Error).message.slice(0, 120)}` }
}
/** 키를 넣어야 켜지는 앱. 키는 저장하지 않는다 */
const makeWithKey: Record<string, (dir: string, key: string) => Server> = {
  'bus-arrival': (dir, key) => busApp(busRelay, key, dir),
  'subway-arrival': (dir, key) => subwayApp(trainRelay, key, dir),
  'bike-station': (dir, key) => bikeApp(bikeRelay(), key, dir),
  'live-chat': (dir, key) => chatApp(createYoutube(key), dir),
}
async function setKey(app: App, key: string) {
  const row = rows.find((r) => r.app.id === app.id)!
  if (!key || row.keyed || !makeWithKey[app.id]) return
  row.keyed = true
  if (app.id === 'bus-arrival') commuteKeys.bus = key
  if (app.id === 'subway-arrival') commuteKeys.subway = key
  await open(row, (dir) => makeWithKey[app.id](dir, key))
}

const url = `http://localhost:${HOME_PORT + SHIFT}`
const home = createHome({ rows: () => rows, look: () => look(), needs: checkNeeds, connect: (a) => connect(a.https, a.port), disconnect: (a) => disconnect(a.https, a.port), setKey })
const busy = await listen(home, HOME_PORT + SHIFT)
if (busy) {
  console.error(`${busy}\n이미 켜 두었다면 ${url} 을 여세요.`)
  process.exit(1)
}
await Promise.all(rows.filter((r) => !keyOf(r.app)).map((r) => open(r, make[r.app.id] ?? plainApp)))
for (const [id, key] of [['bus-arrival', process.env.SEOUL_BUS_KEY], ['subway-arrival', process.env.SEOUL_SUBWAY_KEY], ['bike-station', process.env.SEOUL_OPEN_KEY], ['live-chat', process.env.YOUTUBE_API_KEY]]) if (key) await setKey(rows.find((r) => r.app.id === id)!.app, key)
console.log(`\n안경 앱을 켰습니다. 브라우저에서 ${url} 을 여세요.\n쓰는 동안 이 창을 닫지 마세요. 끄려면 이 창을 닫습니다.\n`)
if (!process.env.NO_BROWSER) {
  const [bin, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url]
  execFile(bin, args, () => {})
}

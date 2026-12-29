// 폰 화면. 안경과 같은 기록을 크게 보고 시작·멈춤·끝내기를 누른다.
import { type Action, averagePace, currentPace, elapsed, type State } from './run.ts'
import { clock, type Gps, km, laps, paceText } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

const STATUS = { idle: '시작하면 거리를 잽니다', running: '기록 중', paused: '일시정지', finished: '끝낸 기록' }
const TROUBLE = { wait: '위치를 찾는 중입니다', lost: '위치가 끊겨 거리가 멈췄습니다', fail: '위치를 받지 못합니다. Even 앱의 위치 권한을 확인해 주세요' }
const BUTTON = { idle: '시작', running: '일시정지', paused: '계속', finished: '처음으로' }

export function createPhone({ press }: { press: (action: Action) => void }) {
  $('toggle').addEventListener('click', () => press('tap'))
  $('stop').addEventListener('click', () => press('finish'))
  $('app').hidden = false

  return {
    render(state: State, now: number, gps: Gps) {
      const { phase } = state
      setText('status', phase === 'running' && gps !== 'ok' ? TROUBLE[gps] : STATUS[phase])
      setText('dist', km(state.dist))
      setText('time', clock(elapsed(state, now)))
      setText('pace-name', phase === 'running' ? '지금 1km' : '평균 1km')
      setText('pace', paceText(phase === 'running' ? currentPace(state, now) : averagePace(state, now)))
      setText('toggle', BUTTON[phase])
      $('stop').hidden = phase !== 'running' && phase !== 'paused'
      const list = $('splits')
      if (list.dataset.key !== String(state.splits)) {
        list.dataset.key = String(state.splits)
        list.replaceChildren(...laps(state.splits).map((t, i) => {
          const li = document.createElement('li')
          li.className = 'item num'
          li.append(Object.assign(document.createElement('span'), { className: 'item-main', textContent: `${i + 1}km` }), clock(t))
          return li
        }))
        $('splits-title').hidden = !state.splits.length
      }
    },
  }
}

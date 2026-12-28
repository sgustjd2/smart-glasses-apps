// 첫 화면의 장면: "챙길 것 확인"을 누를 때 안경 화면이 바뀌는 모습.
// 그림은 checklist/captures의 시뮬레이터 캡처를 배경 그림에 겹친 것이다. 4.2초 한 번 재생하고 결과에서 멈춘다.
import { $ } from './dom.ts'

const demo = $('#demo')
const press = $('#demo-press')
const again = $<HTMLButtonElement>('#demo-again')
let timers: ReturnType<typeof setTimeout>[] = []

const show = (frame: number) => (demo.dataset.frame = String(frame))
const say = (text: string) => {
  press.textContent = text
  press.classList.toggle('on', text !== '')
}

function play() {
  timers.forEach(clearTimeout)
  again.classList.add('off')
  show(1)
  say('')
  const steps: [number, () => void][] = [
    [1000, () => say('누름 ×2')],
    [1800, () => (show(2), say(''))],
    [3200, () => say('누름 ×12')],
    [4200, () => (show(3), say(''), again.classList.remove('off'))],
  ]
  timers = steps.map(([at, step]) => setTimeout(step, at))
}

// 동작 줄이기에서는 가운데 화면(index.html의 처음 상태)을 그대로 둔다.
export function startDemo() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  again.onclick = play
  // 그림을 모두 받은 뒤에 시작해야 빈 화면이 끼지 않는다.
  Promise.all([...demo.querySelectorAll('img')].map((image) => image.decode())).then(play, () => {})
}

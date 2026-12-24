// 견본. 두 앱의 폰 화면을 흉내 내고 브라우저 저장소에 저장한다. 실제 앱에는 들어가지 않는다.
import { toPrompterScript, toTimerSections } from './apply.ts'
import { type Host, openImport } from './import-screen.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const target = () => document.querySelector<HTMLInputElement>('input[name=target]:checked')!.value as Host['target']
const teaching = () => $<HTMLInputElement>('teaching').checked
const saved = () => localStorage.getItem(`sample.${target()}`)

function draw() {
  $('saved').textContent = saved() ?? '아직 없음'
}

function open() {
  const now = target()
  $('home').hidden = true
  void openImport($('import'), {
    target: now,
    storage: {
      get: async (key) => localStorage.getItem(key) ?? '',
      set: async (key, value) => (localStorage.setItem(key, value), true),
    },
    blocked: () => !teaching() ? null
      : now === 'timer'
        ? "강의 중이라 바꾸지 않았습니다. 타이머에서 '처음부터 다시'를 누른 뒤 적용해 주세요."
        : '강의 중이라 바꾸지 않았습니다. 안경을 눌러 멈춘 뒤 적용해 주세요.',
    replaces: () => saved() && (now === 'timer' ? '적용하면 지금 저장된 구간을 바꿉니다.' : '적용하면 지금 저장된 대본과 읽던 위치를 바꿉니다.'),
    apply: async (sections) => {
      const timer = toTimerSections(sections)
      if (now === 'timer' && !timer) return false
      localStorage.setItem(`sample.${now}`, now === 'timer' ? timer!.map((s) => `${s.name} ${s.minutes}분`).join('\n') : toPrompterScript(sections))
      return true
    },
    close: () => {
      $('import').replaceChildren()
      $('home').hidden = false
      draw()
    },
  })
}

$('open').onclick = open
document.querySelectorAll<HTMLInputElement>('input[name=target]').forEach((input) => (input.onchange = draw))
draw()

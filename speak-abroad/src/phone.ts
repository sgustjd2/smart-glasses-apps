// 폰 화면. 고치면 바로 저장한다.
import type { SpeakResult } from './speaker.ts'
import {
  BUILT_IN, type Card, LANG_NAME, type Lang, MINE_GROUP, type Phrase, RATES, type Settings, groupsOf, mineCard,
} from './phrases.ts'

type Host = {
  settings(): Settings
  change(next: Settings): void
  read(text: string, lang: Lang): void
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const TEST_SENTENCE: Record<Lang, string> = { ja: 'こんにちは', en: 'Hello, nice to meet you.' }
const RATE_NAME: Record<(typeof RATES)[number], string> = { 0.6: '아주 천천히', 0.8: '천천히', 1: '보통' }
export type SoundStatus = SpeakResult | 'starting' | 'speaking'
const SOUND: Record<SoundStatus, string> = {
  starting: '폰에 읽기를 요청했습니다.',
  speaking: '읽는 중입니다.',
  done: '다 읽었습니다. 들리지 않았다면 폰의 음량을 올리고, 무음 모드와 이어폰 연결을 확인하세요.',
  stopped: '멈췄습니다.',
  untested: "소리가 시작되지 않았습니다. 위의 '소리 시험'을 누르세요. 이미 눌렀다면 한 번 더 누르세요.",
  blocked: "이번에는 소리가 시작되지 않았습니다. '소리 시험'을 다시 누르세요. 그래도 안 되면 앱을 닫았다가 여세요.",
  noVoice: '폰에 이 언어의 음성이 없습니다. 아이폰 설정의 손쉬운 사용에서 읽기 음성을 받은 뒤 앱을 다시 여세요.',
  failed: '폰이 읽지 못했습니다. 통화나 다른 소리를 끝내고 다시 눌러 주세요.',
}

export function createPhone(host: Host) {
  const soundStatus = $('sound-status')
  const list = $('phrases')
  const restore = $<HTMLButtonElement>('restore')
  const form = $<HTMLFormElement>('add')
  const ko = $<HTMLInputElement>('add-ko')
  const text = $<HTMLInputElement>('add-text')
  const reading = $<HTMLInputElement>('add-reading')

  function button(label: string, name: string, onClick: () => void, className = 'btn') {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = className
    b.textContent = label
    b.ariaLabel = `${name} ${label}`
    b.addEventListener('click', onClick)
    return b
  }

  function remove(id: string) {
    const s = host.settings()
    host.change(s.mine.some((m) => m.id === id)
      ? { ...s, mine: s.mine.filter((m) => m.id !== id) }
      : { ...s, removed: [...s.removed, id] })
    drawList()
  }

  function row(phrase: Phrase) {
    const li = document.createElement('li')
    li.className = 'item'
    const words = document.createElement('div')
    words.className = 'item-main'
    const korean = document.createElement('p')
    korean.textContent = phrase.ko
    const foreign = document.createElement('p')
    foreign.className = 'sub'
    foreign.lang = phrase.lang
    foreign.textContent = phrase.text
    words.append(korean, foreign)
    if (phrase.lang === 'ja') {
      const pron = document.createElement('p')
      pron.className = 'sub'
      pron.textContent = phrase.pron ?? '발음 모름'
      words.append(pron)
    }
    li.append(
      words,
      button('읽기', phrase.ko, () => host.read(phrase.text, phrase.lang)),
      button('삭제', phrase.ko, () => remove(phrase.id), 'btn btn-text'),
    )
    return li
  }

  function drawList() {
    const open = new Set([...list.querySelectorAll('details[open]')].map((d) => (d as HTMLElement).dataset.name))
    list.replaceChildren(...groupsOf(host.settings()).map(({ name, phrases }) => {
      const details = document.createElement('details')
      details.dataset.name = name
      details.open = open.has(name)
      const summary = document.createElement('summary')
      summary.textContent = `${name} ${phrases.length}`
      const ul = document.createElement('ul')
      ul.className = 'list'
      ul.append(...phrases.map(row))
      details.append(summary, ul)
      return details
    }))
    restore.hidden = !host.settings().removed.length
  }

  function drawLang() {
    const { lang } = host.settings()
    $<HTMLInputElement>(`lang-${lang}`).checked = true
    $('add-text-label').textContent = `${LANG_NAME[lang]} 문장`
    $('add-reading-row').hidden = lang !== 'ja'
    drawPreview()
  }

  const draft = () => ({
    lang: host.settings().lang, ko: ko.value.trim(), text: text.value.trim(), reading: reading.value.trim(),
  })

  function drawPreview() {
    const d = draft()
    $('add-preview').textContent = d.lang !== 'ja' || !d.text ? ''
      : `안경에 보일 발음: ${mineCard(d).pron ?? (d.reading ? '발음 모름. 가나를 낱말마다 띄어 쓰거나 한글로 적어 주세요' : '발음 모름. 읽는 법을 적으면 보입니다')}`
  }

  for (const lang of Object.keys(LANG_NAME) as Lang[]) {
    $(`lang-${lang}`).addEventListener('change', () => {
      host.change({ ...host.settings(), lang })
      drawLang()
      drawList()
    })
  }

  const rate = $<HTMLSelectElement>('rate')
  rate.append(...RATES.map((r) => new Option(RATE_NAME[r], String(r))))
  rate.value = String(host.settings().rate)
  rate.addEventListener('change', () => host.change({ ...host.settings(), rate: Number(rate.value) }))

  $('sound-test').addEventListener('click', () => {
    const { lang } = host.settings()
    host.read(TEST_SENTENCE[lang], lang)
  })

  form.addEventListener('input', drawPreview)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const d = draft()
    if (!d.ko || !d.text) return
    const s = host.settings()
    host.change({ ...s, mine: [...s.mine, { id: `m${Date.now()}`, ...d, reading: d.lang === 'ja' ? d.reading : '' }] })
    form.reset()
    drawPreview()
    drawList()
    const mine = list.querySelector<HTMLDetailsElement>(`details[data-name="${MINE_GROUP}"]`)
    if (mine) mine.open = true
  })

  restore.addEventListener('click', () => {
    host.change({ ...host.settings(), removed: [] })
    drawList()
  })

  $('built-in-count').textContent = String(BUILT_IN.reduce((n, [, phrases]) => n + phrases.length, 0))
  drawLang()
  drawList()

  let last: Card | null = null
  $('talk-read').addEventListener('click', () => { if (last) host.read(last.text, last.lang) })

  return {
    talk(status: string) {
      $('talk-status').textContent = status
    },
    /** 방금 옮긴 말 */
    answer(card: Card) {
      last = card
      $('talk-ko').textContent = card.ko
      const foreign = $('talk-text')
      foreign.textContent = card.text
      foreign.lang = card.lang
      $('talk-pron').textContent = card.lang === 'ja' ? (card.pron ?? '발음 모름') : ''
      $('talk-answer').hidden = false
    },
    ready() {
      $('app').hidden = false
    },
    /** bright는 제목 다음의 밝은 줄 수. 없으면 모두 밝게 */
    mirror(view: string, bright?: number) {
      // '> '와 '●'는 안경에서 고른 줄, 녹음 중 표시라 폰에는 옮기지 않는다.
      $('now').replaceChildren(...view.split('\n').map((text, i) => Object.assign(document.createElement('div'), {
        textContent: text.replace(/^\s*(> |● )?/, ''), className: bright === undefined || (i >= 1 && i <= bright) ? '' : 'sub',
      })))
    },
    saved(ok: boolean) {
      $('save-status').textContent = ok ? '저장됨' : '저장하지 못했습니다. 다시 고치면 한 번 더 저장합니다.'
    },
    /** 폰과 안경 중 어디서 읽기를 시켰든 지금 상태를 보여 준다 */
    sound(status: SoundStatus) {
      soundStatus.textContent = SOUND[status]
    },
  }
}

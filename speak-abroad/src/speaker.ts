// 폰의 기본 음성으로 읽는다(웹 표준 speechSynthesis).
//
// 아이폰은 폰 화면을 누르기 전에는 소리를 막을 수 있고, 막을 때 오류를 알려 주지 않는다.
// 폰 화면을 눌렀을 때 speak()를 한 번 부르면 앱을 닫을 때까지 풀린다(WebKit 소스 기준, 실기 미확인).
import type { SpeakEnd } from './flow.ts'
import type { Lang } from './phrases.ts'

/** 이 시간 안에 읽기가 시작되지 않으면 막힌 것으로 본다 */
const START_TIMEOUT_MS = 1500
const LOCALE: Record<Lang, string> = { ja: 'ja-JP', en: 'en-US' }

export type SpeakResult = SpeakEnd | 'stopped'

export function createSpeaker(synth: SpeechSynthesis | undefined = globalThis.speechSynthesis) {
  let turn = 0
  // 읽는 동안 붙잡아 둔다. 놓치면 브라우저가 지워 끝났다는 신호가 오지 않을 수 있다.
  let current: SpeechSynthesisUtterance | undefined
  let interrupt = () => {}
  /** 앱을 연 뒤 한 번이라도 소리가 시작됐는지 */
  let everStarted = false

  function stop() {
    // 취소하는 순간 오류 신호가 올 수 있으므로 먼저 끝낸 것으로 해 둔다
    turn++
    current = undefined
    interrupt()
    synth?.cancel()
  }

  return {
    stop,
    /** 다 읽으면 'done', 못 읽으면 이유, 새로 읽거나 멈추면 'stopped'. onStart는 폰이 실제로 읽기 시작했을 때 부른다. 폰 버튼에서 부를 때는 누른 그 자리에서 바로 불러야 한다. */
    speak(text: string, lang: Lang, rate: number, onStart = () => {}): Promise<SpeakResult> {
      if (!synth) return Promise.resolve('failed')
      const voices = synth.getVoices()
      const voice = voices.find((v) => v.lang.replace('_', '-') === LOCALE[lang]) ?? voices.find((v) => v.lang.startsWith(lang))
      // 목록이 비어 있으면 아직 불러오는 중일 수 있으므로 그대로 읽어 본다
      if (voices.length && !voice) return Promise.resolve('noVoice')
      if (current || synth.speaking || synth.pending) stop()
      const id = ++turn
      const utterance = new SpeechSynthesisUtterance(text)
      current = utterance
      utterance.lang = LOCALE[lang]
      utterance.rate = rate
      if (voice) utterance.voice = voice
      return new Promise((resolve) => {
        interrupt = () => resolve('stopped')
        let started = false
        const finish = (result: SpeakEnd) => {
          if (id === turn && current === utterance) {
            current = undefined
            resolve(result)
          }
        }
        const blocked = () => finish(everStarted ? 'blocked' : 'untested')
        utterance.onstart = () => {
          if (id !== turn || current !== utterance) return
          started = everStarted = true
          onStart()
        }
        // 시작했다는 신호 없이 끝났으면 소리가 났다고 볼 수 없다
        utterance.onend = () => finish(started ? 'done' : 'failed')
        utterance.onerror = (e) => {
          if (e.error === 'not-allowed') blocked()
          else finish(e.error === 'language-unavailable' || e.error === 'voice-unavailable' ? 'noVoice' : 'failed')
        }
        synth.speak(utterance)
        // SDK 0.0.16은 전역 타이머 취소가 엉킬 수 있어 취소하지 않고, 지난 신호는 번호로 거른다
        setTimeout(() => {
          if (started || id !== turn || current !== utterance) return
          blocked()
          synth.cancel()
        }, START_TIMEOUT_MS)
      })
    },
  }
}

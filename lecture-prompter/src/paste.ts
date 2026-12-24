// 대본 칸에 붙여넣은 글을 정리하고, 원하면 원문으로 되돌린다. 안경에는 보내지 않는다.
import { cleanScript } from './clean-script'

// 줄이 많으면 execCommand가 화면을 몇 초씩 멈춘다(시뮬레이터 300줄에 0.5초, 크롬 4천 줄에 7초).
const EXEC_MAX_LINES = 100

/** 되돌리기 안내를 지우는 함수를 돌려준다. 대본을 통째로 바꿀 때 부른다. */
export function setupPaste(input: HTMLTextAreaElement, note: HTMLElement, noteText: HTMLElement, undo: HTMLButtonElement): () => void {
  // 정리해 넣은 구간. length는 그때의 전체 길이로, 앞쪽을 고쳐 구간이 밀린 만큼을 셈한다.
  let pasted: { raw: string; text: string; start: number; length: number } | null = null

  const show = (text: string, canUndo: boolean) => {
    noteText.textContent = text
    undo.hidden = !canUndo
    note.hidden = !text
  }
  const forget = () => {
    pasted = null
    show('', false)
  }

  function replace(start: number, end: number, text: string) {
    const expected = input.value.slice(0, start) + text + input.value.slice(end)
    input.focus()
    input.setSelectionRange(start, end)
    // execCommand로 넣어야 폰의 '실행 취소'가 계속 된다. 너무 길거나 안 되는 곳에서는 직접 바꾼다.
    const short = text.split('\n', EXEC_MAX_LINES + 1).length <= EXEC_MAX_LINES
    if (!short || !document.execCommand?.('insertText', false, text) || input.value !== expected) {
      input.value = expected
      input.setSelectionRange(start + text.length, start + text.length)
    }
  }

  input.addEventListener('paste', e => {
    const raw = e.clipboardData?.getData('text/plain') ?? ''
    const { text, removed } = cleanScript(raw)
    if (!removed.length) {
      if (!pasted) forget() // 지난 안내가 이번 글의 안내로 보이지 않게 한다
      return // 평범한 글은 브라우저가 그대로 붙여넣는다
    }
    e.preventDefault()
    const start = input.selectionStart
    pasted = null
    replace(start, input.selectionEnd, text)
    pasted = { raw: raw.replace(/\r\n?/g, '\n'), text, start, length: input.value.length }
    show(`붙여넣은 글을 정리했습니다. 뺀 것: ${removed.join(', ')}`, true)
  })

  input.addEventListener('input', () => {
    if (!pasted) return
    const shifted = pasted.start + input.value.length - pasted.length
    pasted.length = input.value.length
    if (input.value.startsWith(pasted.text, pasted.start)) return
    if (shifted >= 0 && input.value.startsWith(pasted.text, shifted)) {
      pasted.start = shifted
      return
    }
    // 정리한 글을 고쳤으면 되돌리지 않는다. 고친 내용이 사라지기 때문이다.
    pasted = null
    show('정리한 글을 고쳐서 원래대로 되돌릴 수 없습니다. 원문이 필요하면 다시 붙여넣으세요.', false)
  })

  undo.addEventListener('click', () => {
    if (!pasted) return
    const { raw, text, start } = pasted
    pasted = null
    replace(start, start + text.length, raw)
    show("붙여넣은 원문으로 되돌렸습니다. 안경에 쓰려면 '안경에 보내기'를 누르세요.", false)
  })

  return forget
}

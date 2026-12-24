// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest'
import { setupPaste } from '../src/paste'

const RAW = '# 도입 (10분)\n- **안녕**하세요'
const CLEAN = '도입\n안녕하세요'
let input: HTMLTextAreaElement, note: HTMLElement, text: HTMLElement, undo: HTMLButtonElement, forget: () => void

beforeEach(() => {
  document.body.innerHTML = '<textarea></textarea><div hidden><p></p><button></button></div>'
  input = document.querySelector('textarea')!
  note = document.querySelector('div')!
  text = document.querySelector('p')!
  undo = document.querySelector('button')!
  forget = setupPaste(input, note, text, undo)
})

/** 브라우저의 기본 붙여넣기까지 흉내 낸다. */
function paste(raw: string) {
  const e = Object.assign(new Event('paste', { cancelable: true }), { clipboardData: { getData: () => raw } })
  if (input.dispatchEvent(e)) edit(input.selectionStart, input.selectionEnd, raw)
  return e.defaultPrevented
}
function edit(from: number, to: number, value: string) {
  input.setRangeText(value, from, to, 'end')
  input.dispatchEvent(new Event('input'))
}
const at = (from: number, to = from) => input.setSelectionRange(from, to)

test('커서 위치에 정리한 글만 넣고, 있던 글은 건드리지 않는다', () => {
  input.value = '# 앞 (5분)\n지울 글\n- 끝'
  at(9, 13)
  expect(paste(RAW)).toBe(true)
  expect(input.value).toBe(`# 앞 (5분)\n${CLEAN}\n- 끝`)
})
test('평범한 글은 브라우저에 맡기고 안내도 띄우지 않는다', () => {
  expect(paste('쉬는 시간은 10분')).toBe(false)
  expect(note.hidden).toBe(true)
})
test('원래대로를 누르면 붙여넣은 원문이 된다', () => {
  input.value = '앞\n뒤'
  at(2)
  paste(RAW)
  expect(text.textContent).toContain('제목의 시간')
  expect([note.hidden, undo.hidden]).toEqual([false, false])
  undo.click()
  expect(input.value).toBe(`앞\n${RAW}뒤`)
  expect(undo.hidden).toBe(true)
})
test('되돌린 뒤 평범한 글을 붙여넣으면 지난 안내를 지운다', () => {
  paste(RAW)
  undo.click()
  paste('평범한 글')
  expect(note.hidden).toBe(true)
})
test('앞뒤에 쓴 글은 되돌려도 남는다', () => {
  paste(RAW)
  edit(0, 0, '인사\n')
  edit(input.value.length, input.value.length, '\n마무리')
  edit(0, 1, '')
  undo.click()
  expect(input.value).toBe(`사\n${RAW}\n마무리`)
})
test('정리한 글을 고치면 되돌리기를 끄고 고친 글을 지킨다', () => {
  paste(RAW)
  edit(3, 5, '반갑')
  expect(undo.hidden).toBe(true)
  expect(text.textContent).toContain('다시 붙여넣으세요')
  undo.click()
  expect(input.value).toBe('도입\n반갑하세요')
})
test('다시 붙여넣으면 마지막 것만 되돌린다', () => {
  paste(RAW)
  paste('\n# 실습 5분')
  expect(input.value).toBe(`${CLEAN}\n실습`)
  undo.click()
  expect(input.value).toBe(`${CLEAN}\n# 실습 5분`)
})
test('파일을 열어 대본이 바뀌면 되돌리기를 없앤다', () => {
  paste(RAW)
  input.value = '새 파일'
  forget()
  undo.click()
  expect([input.value, note.hidden]).toEqual(['새 파일', true])
})

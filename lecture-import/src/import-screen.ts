// 노션에서 불러오기 화면. 두 앱에 그대로 옮겨 쓴다. 앱마다 다른 부분은 Host로 받는다.
// 강의안의 글은 남이 쓴 내용일 수 있으므로 textContent로만 넣는다.
import { type Loaded, type LoadError, loadLecture, loadList } from './api.ts'
import { isMinutes } from './apply.ts'
import { MAX_MINUTES } from './convert.ts'
import type { Lecture, LectureItem, Section } from './protocol.ts'

export type Host = {
  target: 'timer' | 'prompter'
  storage: { get(key: string): Promise<string>; set(key: string, value: string): Promise<boolean> }
  /** 지금 바꾸면 안 되는 이유. 진행 중인 강의가 없으면 null */
  blocked(): string | null
  /** 적용하면 사라지는 것. 없으면 null */
  replaces(): string | null
  /** 폰에 저장한다. 실패하면 false */
  apply(sections: Section[]): Promise<boolean>
  close(): void
}

const KEY = 'lectureImport.key'

const ERRORS: Record<LoadError, string> = {
  key: '연결 코드가 맞지 않습니다. 코드를 다시 넣어 주세요.',
  token: '서버가 노션에 들어가지 못했습니다. 서버를 설치한 사람에게 노션 연결을 확인해 달라고 하세요.',
  not_found: '강의안을 찾지 못했습니다. 노션에서 지웠거나 연결을 끊었는지 확인해 주세요.',
  busy: '노션에 요청이 몰렸습니다. 1분쯤 뒤에 다시 시도해 주세요.',
  too_big: '강의안이 너무 길어 끝까지 읽지 못했습니다. 노션에서 페이지를 나눠 주세요.',
  notion: '노션에서 답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  internal: '서버에서 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.',
  offline: '서버에 연결하지 못했습니다. 인터넷과 서버가 켜져 있는지 확인해 주세요.',
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  Object.assign(node, props)
  node.append(...children)
  return node
}
const button = (text: string, onclick: () => void, className = 'btn') => el('button', { type: 'button', textContent: text, onclick, className })

export async function openImport(root: HTMLElement, host: Host) {
  let key = await host.storage.get(KEY)
  let visit = 0 // 화면을 옮긴 뒤 늦게 온 응답을 버린다

  function show(title: string, ...children: (Node | string)[]) {
    visit++
    const heading = el('h2', { textContent: title, tabIndex: -1, className: 'title' })
    root.replaceChildren(heading, ...children)
    root.scrollIntoView()
    heading.focus({ preventScroll: true })
    return visit
  }

  async function load<T>(title: string, waiting: string, request: Promise<Loaded<T>>, retry: () => void, done: (value: T) => void) {
    const mine = show(title, el('p', { role: 'status', textContent: waiting }), button('닫기', host.close))
    const result = await request
    if (mine !== visit || !root.isConnected) return
    if (result.ok) return done(result.value)
    if (result.error === 'key') return askKey(ERRORS.key)
    show(title, el('p', { role: 'alert', className: 'error', textContent: ERRORS[result.error] }),
      el('div', { className: 'actions' }, button('다시 시도', retry, 'btn btn-primary'), button('연결 코드 바꾸기', () => askKey()), button('닫기', host.close)))
  }

  function askKey(error = '') {
    const input = el('input', { id: 'import-key', className: 'input', type: 'password', autocomplete: 'off', required: true })
    input.setAttribute('aria-describedby', 'import-key-help')
    const message = el('p', { role: 'alert', className: 'error', textContent: error })
    const form = el('form', {
      onsubmit: async (e) => {
        e.preventDefault()
        const value = input.value.trim()
        // 한글이 섞인 코드는 요청을 보내지 못해 서버가 꺼진 것처럼 보인다.
        if (!/^[\x21-\x7e]+$/.test(value)) return void (message.textContent = '연결 코드는 영문, 숫자, 기호로만 되어 있습니다. 다시 확인해 주세요.')
        key = value
        if (await host.storage.set(KEY, key)) void list()
        else message.textContent = '연결 코드를 저장하지 못했습니다. 다시 시도해 주세요.'
      },
    },
      el('label', { htmlFor: 'import-key', className: 'field-label', textContent: '연결 코드' }),
      input,
      el('p', { id: 'import-key-help', className: 'note', textContent: '서버를 설치한 사람이 정한 코드입니다. 노션 비밀번호가 아닙니다. 이 폰에만 저장합니다.' }),
      message,
      el('div', { className: 'actions' }, el('button', { type: 'submit', className: 'btn btn-primary', textContent: '연결하기' }), button('닫기', host.close)))
    show('노션 연결', form)
  }

  const list = () => load('강의안 고르기', '노션에서 강의안 목록을 가져오는 중입니다.', loadList(key), list, ({ lectures }) => showList(lectures))

  function showList(lectures: LectureItem[]) {
    const items = lectures.map((item) => {
      const date = item.editedAt && `${new Date(item.editedAt).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })} 수정`
      const name = item.title || '제목 없는 강의안'
      const pick = button('고르기', () => void open(item))
      pick.ariaLabel = `${name} 고르기`
      return el('li', { className: 'item' }, el('div', { className: 'item-main' },
        el('div', { textContent: name }), el('div', { className: 'sub', textContent: date || '' })), pick)
    })
    show('강의안 고르기',
      items.length
        ? el('ul', { className: 'panel list' }, ...items)
        : el('p', { textContent: '연결된 강의안이 없습니다. 노션에서 강의안을 열고 오른쪽 위 ••• 메뉴의 연결에서 추가해 주세요.' }),
      el('p', { className: 'note', textContent: '방금 연결한 강의안은 조금 뒤에 나올 수 있습니다.' }),
      el('div', { className: 'actions' }, button('새로 고침', list), button('연결 코드 바꾸기', () => askKey()), button('닫기', host.close)))
  }

  const open = (item: LectureItem) =>
    load(item.title || '제목 없는 강의안', '강의안을 읽는 중입니다. 긴 강의안은 1분쯤 걸릴 수 있습니다.', loadLecture(key, item.id), () => void open(item), preview)

  function preview({ title, sections, warnings }: Lecture) {
    const timer = host.target === 'timer'
    const draft = sections.map((s) => ({ ...s }))
    const total = el('p', { className: 'note' })
    const message = el('p', { role: 'alert', className: 'error' })
    const inputs: HTMLInputElement[] = []

    function drawTotal() {
      const missing = draft.filter((s) => !isMinutes(s.minutes)).length
      const sum = draft.reduce((n, s) => n + (isMinutes(s.minutes) ? s.minutes : 0), 0)
      total.textContent = `구간 ${draft.length}개, 전체 ${sum}분` + (missing ? `. 시간이 없는 구간 ${missing}개는 뺀 합계입니다.` : '')
    }

    const rows = draft.map((s, i) => {
      const row = el('li', {}, el('strong', { textContent: s.name }))
      if (timer) {
        const input = el('input', { id: `import-minutes-${i}`, className: 'input', type: 'number', inputMode: 'numeric', min: '1', max: String(MAX_MINUTES), value: String(s.minutes ?? '') })
        const check = () => input.setAttribute('aria-invalid', String(!isMinutes(s.minutes)))
        input.setAttribute('aria-label', `${s.name} 예정 시간(분)`)
        input.oninput = () => {
          s.minutes = input.value ? Number(input.value) : null
          check()
          drawTotal()
        }
        check()
        inputs.push(input)
        row.append(el('div', { className: 'minutes' }, input, '분', el('span', { className: 'error', textContent: `1~${MAX_MINUTES} 사이로 넣어 주세요` })))
      } else {
        row.append(el('p', { className: 'note', textContent: s.minutes === null ? '시간 없음' : `${s.minutes}분` }))
      }
      row.append(s.script
        ? el('details', {}, el('summary', { textContent: `대본 보기 (${s.script.length}자)` }), el('p', { className: 'script', textContent: s.script }))
        : el('p', { className: 'note', textContent: '대본 없음' }))
      return row
    })

    async function apply() {
      const reason = host.blocked() // 미리보기를 연 뒤에 강의를 시작했을 수 있어 누를 때 확인한다
      if (reason) return void (message.textContent = reason)
      const wrong = timer ? draft.findIndex((s) => !isMinutes(s.minutes)) : -1
      if (wrong >= 0) {
        message.textContent = `'${draft[wrong].name}'의 시간을 1~${MAX_MINUTES}분 사이로 넣어 주세요.`
        return inputs[wrong].focus()
      }
      applyButton.disabled = true
      const saved = await host.apply(draft).catch(() => false)
      applyButton.disabled = false
      if (!saved) return void (message.textContent = '폰에 저장하지 못했습니다. 다시 시도해 주세요.')
      show('저장했습니다', el('p', { textContent: `'${title}'을(를) 이 폰에 저장했습니다. 이제 인터넷이 없어도 강의할 수 있습니다.` }),
        el('p', { className: 'note', textContent: '노션에서 강의안을 고치면 다시 불러와야 합니다.' }), button('닫기', host.close, 'btn btn-primary'))
    }
    const applyButton = button(timer ? '타이머에 적용' : '프롬프터에 적용', () => void apply(), 'btn btn-primary')

    drawTotal()
    message.textContent = host.blocked() ?? ''
    const replaces = host.replaces()
    show(title,
      el('p', { className: 'note', textContent: timer ? '타이머는 구간 이름과 시간만 저장합니다. 대본은 강의 프롬프터에서 불러오세요.' : '프롬프터는 구간 이름과 대본을 저장합니다.' }),
      ...(warnings.length ? [el('section', { className: 'panel notice' }, el('h3', { textContent: `확인할 점 ${warnings.length}가지` }), el('ul', {}, ...warnings.map((w) => el('li', { textContent: w }))))] : []),
      ...(draft.length ? [total, el('ol', { className: 'panel list sections' }, ...rows), ...(replaces ? [el('p', { textContent: replaces })] : []), message] : []),
      el('div', { className: 'actions' }, ...(draft.length ? [applyButton] : []), button('다른 강의안', list)))
  }

  if (key) void list()
  else askKey()
}

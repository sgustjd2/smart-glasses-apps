import { connect } from './account.ts'
import { el } from './dom.ts'

connect(() => {})

for (const block of document.querySelectorAll('.guide pre')) {
  const button = el('button', { type: 'button', className: 'button second' }, '복사하기')
  button.onclick = () =>
    navigator.clipboard.writeText(block.textContent!).then(
      () => (button.textContent = '복사했습니다'),
      () => {
        block.closest('details')!.open = true
        button.textContent = '복사하지 못했습니다. 글을 길게 눌러 복사하세요.'
      },
    )
  block.closest('details')!.before(button)
}

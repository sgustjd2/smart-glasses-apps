import {
  CreateStartUpPageContainer, OsEventTypeList, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade, waitForEvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { type Action, next, screenText } from './counter.ts'

const STORAGE_KEY = 'count.v1'

async function start() {
  const bridge = await waitForEvenAppBridge()
  let count = Number(await bridge.getLocalStorage(STORAGE_KEY)) || 0

  // 조작을 받는 상자(isEventCapture: 1)는 화면마다 정확히 하나여야 한다.
  const page = () => ({
    containerTotalNum: 1,
    textObject: [new TextContainerProperty({ containerID: 1, containerName: 'main', xPosition: 8, yPosition: 96, width: 560, height: 96, content: screenText(count), isEventCapture: 1 })],
  })
  // 화면만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절된다. 그때는 다시 만든다.
  const created = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page()))
  if (created !== StartUpPageCreateResult.success) await bridge.rebuildPageContainer(new RebuildPageContainer(page()))

  const phone = document.getElementById('value')!
  phone.textContent = String(count)

  // 안경과 폰 저장소는 한 번에 하나씩 부른다.
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = (job: () => Promise<unknown>) => (last = last.then(job).catch((error) => console.error(error)))

  function press(action: Action) {
    count = next(count, action)
    phone.textContent = String(count)
    inTurn(() => bridge.setLocalStorage(STORAGE_KEY, String(count)))
    inTurn(() => bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'main', content: screenText(count) })))
  }

  let lastSwipe = -Infinity
  bridge.onEvenHubEvent((event) => {
    const envelope = event.sysEvent ?? event.textEvent
    if (!envelope) return
    // 누르기(0)는 값이 비어서 온다.
    const type = envelope.eventType ?? OsEventTypeList.CLICK_EVENT
    if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) return void bridge.shutDownPageContainer(1)
    if (type === OsEventTypeList.FOREGROUND_ENTER_EVENT) return void inTurn(() => bridge.rebuildPageContainer(new RebuildPageContainer(page())))
    const now = Date.now()
    if (type === OsEventTypeList.SCROLL_BOTTOM_EVENT || type === OsEventTypeList.SCROLL_TOP_EVENT) {
      // 한 번 민 것이 여러 번 들어올 수 있다.
      if (now - lastSwipe < 500) return
      lastSwipe = now
      press(type === OsEventTypeList.SCROLL_BOTTOM_EVENT ? 'down' : 'up')
    } else if (type === OsEventTypeList.CLICK_EVENT && now - lastSwipe >= 1500) press('tap')
  })
}

start().catch((error) => {
  console.error(error)
  document.getElementById('value')!.textContent = '앱을 열지 못했습니다'
})

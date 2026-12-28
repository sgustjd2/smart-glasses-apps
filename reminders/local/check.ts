// 이 맥에서 미리 알림을 읽을 수 있는지 본다. 내용은 찍지 않고 개수와 걸린 시간만 알린다. 아무것도 바꾸지 않는다.
import { Failure, readTasks } from './mac.ts'

const from = Date.now()
try {
  const tasks = await readTasks()
  console.log(`읽기 성공: 남은 할 일 ${tasks.length}개, 목록 ${new Set(tasks.map((t) => t.list)).size}개, 기한 있는 것 ${tasks.filter((t) => t.due !== null).length}개, ${((Date.now() - from) / 1000).toFixed(1)}초`)
} catch (error) {
  console.error(error instanceof Failure && error.code === 'permission'
    ? '접근이 허용되지 않았습니다. 시스템 설정 > 개인정보 보호 및 보안 > 자동화에서 터미널의 "미리 알림"을 켜세요.'
    : `읽지 못했습니다(${error instanceof Failure ? error.code : '알 수 없음'})`)
  process.exitCode = 1
}

// 인증키 없이 화면을 시험할 때 쓰는 가상 도착정보. 시각과 열차는 실제와 다르다.
const start = Date.now()
const TRAINS: [string, string, string, number, string][] = [
  ['1002', '내선', '성수행 - 역삼방면', 130, '일반'], ['1002', '내선', '성수행 - 역삼방면', 420, '일반'],
  ['1002', '외선', '신도림행 - 교대방면', 250, '일반'], ['1002', '외선', '신도림행 - 교대방면', 610, '일반'],
  ['1077', '상행', '신사행 - 신논현방면', 95, '일반'], ['1077', '하행', '광교행 - 양재방면', 0, '급행'],
]
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 19).replace('T', ' ')

export async function demoFetch(): Promise<Response> {
  const passed = Math.floor((Date.now() - start) / 1000)
  const realtimeArrivalList = TRAINS.map(([subwayId, updnLine, trainLineNm, sec, btrainSttus]) => ({
    subwayId, updnLine, trainLineNm, btrainSttus, lstcarAt: '0', recptnDt: kst(Date.now()),
    barvlDt: String(sec && ((((sec - passed) % 900) + 900) % 900 || 900)), arvlCd: '99', arvlMsg2: sec ? '운행중' : '[3]번째 전역 (선릉)',
  }))
  return new Response(JSON.stringify({ errorMessage: { code: 'INFO-000' }, realtimeArrivalList }))
}

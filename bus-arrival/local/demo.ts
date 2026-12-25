// 인증키 없이 화면을 시험할 때 쓰는 가상 버스 서버. 노선과 정류장은 실제와 다르다.
const STATIONS = [['99001', '시험회사앞'], ['99002', '시험회사앞'], ['99003', '시험역 1번출구'], ['0', '시험차고지']]
const BUSES: [string, string, string, number, number][] = [
  ['1', '시험472', '시험역', 205, 660], ['2', '시험3412', '시험공원', 560, 1300], ['3', '시험마을01', '시험시장', 40, 500],
  ['4', '시험9401', '시험신도시', 1500, 2900], ['5', '시험N13', '시험터미널', -1, -1],
]
const message = (sec: number) => (sec < 0 ? '운행종료' : sec < 60 ? '곧 도착' : `${Math.floor(sec / 60)}분${sec % 60}초후[${Math.ceil(sec / 100)}번째 전]`)
const start = Date.now()

export async function demoFetch(url: string): Promise<Response> {
  const { pathname, searchParams } = new URL(url)
  const passed = Math.floor((Date.now() - start) / 1000)
  const left = (sec: number) => (sec < 0 ? sec : (((sec - passed) % 3000) + 3000) % 3000)
  const itemList = pathname.endsWith('getStationByPos')
    ? STATIONS.slice(0, 3).map(([arsId, stationNm], i) => ({ arsId, stationNm, dist: String(40 + i * 60) }))
    : pathname.endsWith('getStationByName')
    ? STATIONS.filter(([, name]) => name.includes(searchParams.get('stSrch') ?? '')).map(([arsId, stNm]) => ({ arsId, stNm, stId: `1${arsId}` }))
    : BUSES.map(([busRouteId, rtNm, adirection, a, b], i) => ({
      busRouteId, rtNm, adirection, stNm: '시험회사앞', nxtStn: searchParams.get('arsId') === '99002' ? '시험병원' : '시험시청',
      arrmsg1: message(left(a)), arrmsg2: message(left(b)), isLast1: i === 3 ? '1' : '0', isLast2: '0', isFullFlag1: '0', isFullFlag2: '0',
    }))
  return new Response(JSON.stringify({ msgHeader: { headerCd: itemList.length ? '0' : '4', headerMsg: '' }, msgBody: { itemList } }))
}

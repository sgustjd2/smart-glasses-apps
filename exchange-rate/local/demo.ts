// 화면을 볼 때 쓰는 가상 환율(어림값).
export const demoFetch = async () => new Response(JSON.stringify({
  result: 'success', time_last_update_unix: Math.floor(Date.now() / 1000),
  rates: { USD: 1, KRW: 1450, JPY: 1450 / 8.242, VND: 26100 },
}))

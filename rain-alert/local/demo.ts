// 화면을 볼 때 쓰는 가상 예보. 두 시간 뒤부터 비가 온다.
export const demoForecast = (now: number) => {
  const top = Math.ceil(now / 3_600_000) * 3600
  const hours = Array.from({ length: 14 }, (_, i) => i)
  return {
    current: { temperature_2m: 3, precipitation: 0, snowfall: 0 },
    hourly: {
      time: hours.map((i) => top + i * 3600),
      temperature_2m: hours.map((i) => 3 - Math.floor(i / 3)),
      precipitation: hours.map((i) => (i >= 2 && i <= 4 ? 0.8 : 0)),
      snowfall: hours.map(() => 0),
      precipitation_probability: hours.map((i) => (i >= 2 && i <= 4 ? 60 : 10)),
    },
  }
}

export const demoFetch = async () => new Response(JSON.stringify(demoForecast(Date.now())))

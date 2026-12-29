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

export const demoAir = (now: number) => {
  const top = Math.floor(now / 3_600_000) * 3600
  const hours = Array.from({ length: 14 }, (_, i) => i)
  return {
    current: { pm10: 95, pm2_5: 28 },
    hourly: { time: hours.map((i) => top + i * 3600), pm10: hours.map((i) => 95 - i * 6), pm2_5: hours.map((i) => 28 - i * 2) },
  }
}

export const demoFetch = async (url: string) => new Response(JSON.stringify(url.includes('air-quality') ? demoAir(Date.now()) : demoForecast(Date.now())))

// 시험용 가짜 캘린더. 지금 시각을 기준으로 만든다.
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
const event = (uid: string, start: number, minutes: number, lines: string[]) =>
  ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + minutes * 60_000)}`, ...lines, 'END:VEVENT']

export function demoIcs(now = Date.now()): string {
  const MIN = 60_000
  return ['BEGIN:VCALENDAR', 'VERSION:2.0',
    ...event('a', now - 30 * MIN, 60, ['SUMMARY:오전 팀 회의', 'LOCATION:2층 회의실']),
    ...event('b', now + 40 * MIN, 120, ['SUMMARY:생성형 AI 실무 강의', 'LOCATION:3층 302호', 'DESCRIPTION:노트북 어댑터와 HDMI 젠더 챙기기\\n시작 10분 전에 출석부 받기\\n2교시는 실습 위주로 진행']),
    ...event('c', now + 26 * 60 * MIN, 60, ['SUMMARY:담당자 미팅', 'LOCATION:1층 카페']),
    'END:VCALENDAR'].join('\r\n')
}

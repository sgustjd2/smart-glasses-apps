// 목록과 상세의 앱 아이콘. 그림은 public/images/icons의 Lucide SVG다.
import { el } from './dom.ts'
import type { Entry } from './catalog.ts'

const BY_ID: Record<string, string> = {
  'lecture-timer': 'timer',
  'lecture-prompter': 'scroll-text',
  'lecture-feedback': 'messages-square',
  'slide-remote': 'presentation',
  'meeting-notes': 'notebook-pen',
  'speak-abroad': 'languages',
  caption: 'messages-square',
  'trip-plan': 'map',
  'daily-words': 'book-a',
  checklist: 'list-checks',
  'shopping-list': 'shopping-cart',
  'cooking-guide': 'chef-hat',
  'parcel-track': 'package',
  'home-appliances': 'air-vent',
  'bus-arrival': 'bus',
  commute: 'train-front',
  'split-bill': 'calculator',
  'sing-along': 'mic-vocal',
  'live-chat': 'message-circle',
  'exhibit-guide': 'landmark',
  'speaking-coach': 'gauge',
  'next-event': 'calendar',
  'subway-arrival': 'train-front',
  'bike-station': 'bike',
  'rain-alert': 'cloud-rain',
  'exchange-rate': 'coins',
  'workout-timer': 'dumbbell',
  'nearby-places': 'map-pin',
  'cave-light': 'map',
  'walk-run': 'gauge',
  'moment-mark': 'list-checks',
  reminders: 'bell',
  'ai-board': 'layout-dashboard',
  'daily-brief': 'newspaper',
  'daily-recap': 'notebook-pen',
  'music-remote': 'mic-vocal',
  'news-headlines': 'newspaper',
}

/** 이름 옆의 그림이라 읽어 주지 않는다. 다른 사람이 올린 앱은 모두 안경 모양이다. */
export function appIcon(app: Pick<Entry, 'id' | 'maker'>): HTMLElement {
  const icon = el('span', { className: 'app-icon', ariaHidden: 'true' })
  const name = (app.maker === undefined && BY_ID[app.id]) || 'glasses'
  icon.style.setProperty('--icon', `url(/images/icons/${name}.svg)`)
  return icon
}

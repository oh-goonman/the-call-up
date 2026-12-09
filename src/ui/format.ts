import { teamDisplayName, TEAMS, type Level, type Nationality } from '../data/teams'
import type { CareerEvent } from '../career/events'
import type { BattingLine, PitchingLine } from '../sim/game'
import { RATING_KO } from '../career/decisions'
import { dateOfDay } from '../career/schedule'
import { clubKey, type MyAction, type Rating, type World } from '../career/world'

export function formatBatLine(l: BattingLine): string {
  const parts = [`${l.ab}타수`, `${l.h}안타`]
  for (const [n, label] of [[l.hr, '홈런'], [l.rbi, '타점'], [l.bb, '볼넷'], [l.k, '삼진'], [l.sb, '도루']] as const) if (n > 0) parts.push(`${n}${label}`)
  return parts.join(' ')
}

export function formatPitchLine(l: PitchingLine): string {
  const whole = Math.floor(l.outs / 3), frac = l.outs % 3
  const innings = frac === 0 ? `${whole}이닝` : `${whole ? `${whole} ` : ''}${frac}/3이닝`
  const parts = [innings, `${l.h}피안타`, `${l.r}실점`, `${l.k}삼진`]
  if (l.bb > 0) parts.push(`${l.bb}볼넷`)
  if (l.hr > 0) parts.push(`${l.hr}피홈런`)
  return parts.join(' ')
}

export function formatDate(dayIndex: number): string {
  const { month, dom } = dateOfDay(dayIndex)
  return `${month}월 ${dom}일`
}

export const ratingLabel = (r: Rating): string => RATING_KO[r]
export const levelLabel = teamDisplayName

export function standingsRows(world: World, level: Level, league: 'AL' | 'NL'): { team: string; w: number; l: number; pct: string }[] {
  return TEAMS.filter(t => t.league === league)
    .map(t => {
      const s = world.standings[clubKey(t.id, level)]
      const p = s.w + s.l ? s.w / (s.w + s.l) : 0
      return { team: level === 'MLB' ? t.nameKo : teamDisplayName(t.id, level), w: s.w, l: s.l, p, pct: p >= 1 ? '1.000' : p.toFixed(3).replace(/^0/, '') }
    })
    .sort((a, b) => b.p - a.p || b.w - a.w)
    .map(({ team, w, l, pct }) => ({ team, w, l, pct }))
}

export const NATIONALITY_KO: Record<Nationality, string> = {
  USA: '미국', DOM: '도미니카공화국', VEN: '베네수엘라', CUB: '쿠바', MEX: '멕시코', PUR: '푸에르토리코',
  CAN: '캐나다', PAN: '파나마', COL: '콜롬비아', KOR: '한국', JPN: '일본',
}
export const ACTION_KO: Record<MyAction['kind'], string> = {
  batting: '타격 훈련', fielding: '수비 훈련', conditioning: '컨디셔닝', pitching: '투구 훈련', rest: '휴식', coach: '코치 면담',
}
export const AXIS_KO = { s1: '1축 · 유형', s2: '2축 · 경기 스타일', s3: '3축 · 승부 성향' } as const
export const STOP_KO: Record<CareerEvent['kind'] | 'done', string> = {
  injury: '부상', recovered: '부상 회복', promotion: '승격', demotion: '강등', allstar: '올스타 선정', postseason: '포스트시즌 진출',
  phase: '시즌 단계 변경', award: '수상', positionOffer: '포지션 제안', retired: '은퇴', news: '소식', npc: 'NPC 대사', done: '요청한 만큼 진행했습니다',
}

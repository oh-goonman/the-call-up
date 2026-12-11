import { LEVELS, teamDisplayName, TEAMS, type Level, type Nationality } from '../data/teams'
import { overall } from '../career/overall'
import { MIN_SALARY_K, POSITION_KO, SERVICE_DAYS_PER_YEAR } from '../career/rules'
import { optionsLeft, serviceYears } from '../career/roster'
import type { CareerEvent } from '../career/events'
import type { BattingLine, PitchingLine } from '../sim/game'
import { RATING_KO } from '../career/decisions'
import { dateOfDay } from '../career/schedule'
import type { LlmSettings } from '../llm/settings'
import { npcOf, ROLE_KO, type NpcRole } from '../npc/state'
import { marketValue, payroll, teamBudget } from '../career/market'
import { clubKey, type MyAction, type PlayerStatus, type Rating, type Talk, type Terms, type World } from '../career/world'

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

const NPC_ORDER: NpcRole[] = ['manager', 'coach', 'medical', 'front', 'media']
/** 소식함의 NPC 표: 소속 팀 기준 5역할. 처음 보는 NPC는 이때 만들어진다. */
export function formatNpcRows(world: World): { role: string; name: string; trust: number; memory: string[] }[] {
  return NPC_ORDER.map(r => { const n = npcOf(world, r); return { role: ROLE_KO[r], name: n.name, trust: Math.round(n.trust), memory: [...n.memory] } })
}

/** 설정 입력의 문제(저장 전에 막는다). */
export function settingsErrors(s: LlmSettings): string[] {
  const out: string[] = []
  if (!/^https?:\/\/\S+$/i.test(s.ollamaUrl.trim())) out.push('Ollama 주소는 http:// 또는 https://로 시작해야 합니다.')
  if (!(s.geminiMinIntervalMs >= 0 && s.geminiMinIntervalMs <= 60_000)) out.push('호출 간격은 0~60000ms여야 합니다.')
  if (!s.ollamaModel.trim()) out.push('Ollama 모델 이름이 비어 있습니다.')
  if (!s.geminiModel.trim()) out.push('Gemini 모델 이름이 비어 있습니다.')
  return out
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
  injury: '부상', recovered: '부상 회복', promotion: '승격', demotion: '강등', dfa: '40인에서 제외(DFA)', trade: '이적', allstar: '올스타 선정', postseason: '포스트시즌 진출',
  phase: '시즌 단계 변경', award: '수상', positionOffer: '포지션 제안', consent: '동의 요청', retired: '은퇴', news: '소식', npc: 'NPC 대사', offer: '계약 제안', done: '요청한 만큼 진행했습니다',
}

export type RosterRow = { name: string; position: string; age: number; level: string; status: '현역' | 'IL' | '40인(마이너)'; serviceYears: number; optionsLeft: number }
/** 소속 팀 40인 명단 전부. 현역 → IL → 마이너 순, 같은 그룹 안에서는 overall 내림차순. */
export function rosterRows(world: World, teamId: string): RosterRow[] {
  const levelOf = (id: string) => LEVELS.find(l => world.clubs[clubKey(teamId, l)]?.includes(id))
  const rank = { '현역': 0, 'IL': 1, '40인(마이너)': 2 } as const
  return world.forty[teamId].map(id => {
    const p = world.players[id], st = world.status[id], lv = levelOf(id)
    const status: RosterRow['status'] = st.il ? 'IL' : lv === 'MLB' ? '현역' : '40인(마이너)'
    return { id, o: overall(p), row: { name: p.name, position: p.position === 'P' ? '투수' : POSITION_KO[p.position], age: p.age, level: lv ? teamDisplayName(teamId, lv) : '-', status, serviceYears: serviceYears(st), optionsLeft: optionsLeft(st) } }
  }).sort((a, b) => rank[a.row.status] - rank[b.row.status] || b.o - a.o || (a.id < b.id ? -1 : 1)).map(x => x.row)
}

export function serviceLabel(st: PlayerStatus): string {
  return `서비스 ${serviceYears(st)}년 ${st.mlbDays % SERVICE_DAYS_PER_YEAR}일 · 옵션 ${optionsLeft(st)}년 남음`
}

export const formatSalary = (k: number): string => `${(k / 1000).toFixed(1)}M$`

export function contractLine(world: World, id: string): string {
  const c = world.status[id].contract
  if (!TEAMS.some(t => world.forty[t.id].includes(id))) return '마이너 계약' // 40인에서 빠진 선수의 옛 계약은 무시
  if (c) return `연봉 ${formatSalary(c.salaryK)} · ${c.yearsLeft}년 남음`
  return TEAMS.some(t => world.forty[t.id].includes(id)) ? `최저 연봉 ${formatSalary(MIN_SALARY_K)}` : '마이너 계약'
}

/** 30개 구단의 연봉 총액·예산·여유. 총액 내림차순. */
export function payrollRows(world: World): { teamId: string; payroll: number; budget: number; room: number }[] {
  return TEAMS.map(t => { const p = payroll(world, t.id), budget = teamBudget(world, t.id); return { teamId: t.id, payroll: p, budget, room: budget - p } })
    .sort((a, b) => b.payroll - a.payroll || (a.teamId < b.teamId ? -1 : 1))
}

/** FA 시장: 적정 연봉 높은 순 상위 limit명. */
export function faRows(world: World, limit: number): { id: string; name: string; position: string; age: number; ovr: number; ask: number }[] {
  return world.freeAgents.map(id => ({ id, ask: marketValue(world, id) }))
    .sort((a, b) => b.ask - a.ask || (a.id < b.id ? -1 : 1)).slice(0, limit)
    .map(({ id, ask }) => { const p = world.players[id]; return { id, name: p.name, position: p.position === 'P' ? '투수' : POSITION_KO[p.position], age: p.age, ovr: Math.round(overall(p)), ask } })
}

export const termsLine = (t: Terms): string => `${t.years}년 · 연 ${formatSalary(t.salaryK)}`

const TALK_KIND_KO: Record<Talk['kind'], string> = { arbitration: '연봉 조정', extension: '연장 계약', fa: 'FA 계약' }
const TALK_STATE_KO: Record<Talk['state'], string> = { open: '협상 중', final: '합의 (수락해야 계약)', agreed: '계약 완료', failed: '결렬' }

export function talkRows(world: World): { teamId: string; team: string; kind: string; terms: string; deadline: string; state: string }[] {
  return world.me.talks.map(t => ({
    teamId: t.teamId, team: teamDisplayName(t.teamId, 'MLB'), kind: TALK_KIND_KO[t.kind], terms: termsLine(t.terms),
    // 마감 없는 시즌 중 요청은 closeTalks가 1주(0부터)로 본다. 화면 주차는 1부터
    deadline: t.kind === 'fa' && t.deadlineWeek === null ? '서명해야 진행됩니다' : `비시즌 ${(t.deadlineWeek ?? 1) + 1}주차까지`, state: TALK_STATE_KO[t.state],
  }))
}

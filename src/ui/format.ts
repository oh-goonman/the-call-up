import { injuryLabel } from '../career/injury-cause'
import { money } from '../units'
import { levelStats } from '../career/level-stats'
import { keyStats } from './records'
import { shownNumber } from '../career/numbers'
import { minorContractOf } from '../career/minor-contract'
import { trainableFamilies, trainablePositions } from '../career/training'
import { gradeName } from '../sim/grade'
import { FAMILY_KO, PITCH_INFO, repertoireOf, type PitchFamily, type PitchType } from '../sim/repertoire'
import { PLAN_NAME, ROLE_NAME, type Plan, type Role } from '../career/role'
import { GOAL_NAME, type Goal } from '../career/goal'
import { inMinorPost } from '../career/minor-post'
import { streakOf } from '../career/streak'
import { AGENT_EVAL_SPREAD, AGENT_TIERS, FA_OFFERS_MAX, posKo } from '../career/rules'
import { opinionOf } from '../career/opinion'
import { eventStaff } from '../career/event-staff'
import { LEVEL_NAME_KO, LEVELS, teamDisplayName, TEAMS, NATIONALITY_KO, type Level, type Nationality } from '../data/teams'
import { TOURNAMENT_KO } from '../career/intl/offseason'
import { aflDate } from '../career/afl'
import { intlDate } from '../career/intl/tournament'
import { LEAGUES, leagueKey } from '../career/fall-leagues'
import { inEvent, invitePending } from '../career/event-day'
import { absDay, inningsText } from '../career/form'
import { overall } from '../career/overall'
import { MINOR_FA_SEASONS, OPTION_RECALL_DAYS, POSITION_KO, SERVICE_DAYS_PER_YEAR, OFFSEASON } from '../career/rules'
import { optionsLeft, recallWait, serviceYears } from '../career/roster'
import { validateAction } from '../career/training'
import type { CareerEvent } from '../career/events'
import { currentItem, weekDate, type AgendaItem } from '../career/agenda'
import { earnedRuns, type BattingLine, type PitchingLine } from '../sim/game'
import type { FieldPosition, Player, Position } from '../sim/types'
import { RATING_KO } from '../career/decisions'
import { dateOfDay } from '../career/schedule'
import type { LlmSettings } from '../llm/settings'
import { npcOf, ROLE_KO, type NpcRole } from '../npc/state'
import { cbtTax, effectiveBudget, marketValue, payroll, payrollRoom, salaryOf } from '../career/market'
import { clubKey, leagueShort, myRatings, type Clauses, type Entry, type Incentive, type MyAction, type NewsItem, type PlayerStatus, type Rating, type Talk, type Terms, type World } from '../career/world'
import { winPct } from '../career/standings'
import { keysOf } from '../util'

export function formatBatLine(l: BattingLine): string {
  const parts = [`${l.ab}타수`, `${l.h}안타`]
  for (const [n, label] of [[l.hr, '홈런'], [l.rbi, '타점'], [l.bb, '볼넷'], [l.k, '삼진'], [l.sb, '도루'], [l.e ?? 0, '실책']] as const) if (n > 0) parts.push(`${n}${label}`)
  if (l.ph > 0) parts.push(`대타 ${l.ph}`)
  return parts.join(' ')
}

export function formatPitchLine(l: PitchingLine): string {
  const parts = [inningsText(l.outs), `${l.h}피안타`, `${l.r}실점(${earnedRuns(l)}자책)`, `${l.k}삼진`]
  if (l.bb > 0) parts.push(`${l.bb}볼넷`)
  if (l.hbp > 0) parts.push(`${l.hbp}사구`)
  if (l.hr > 0) parts.push(`${l.hr}피홈런`)
  return parts.join(' ')
}

export function formatDate(dayIndex: number): string {
  const { month, dom } = dateOfDay(dayIndex)
  return `${month}월 ${dom}일`
}

/** 대회 중 제목. day는 보여 줄 대회 날짜(0부터, 기본은 오늘) */
export function intlHeader(world: World, day = world.afl?.day ?? world.intl?.day ?? 0): string | null {
  if (world.afl) return `${aflDate(day, leagueKey(world.afl))} · ${world.afl.league ? LEAGUES[world.afl.league].name : 'AFL'} · ${day + 1}일차`
  const s = world.intl
  if (!s) return null
  return `${intlDate(s.kind, day)} · ${TOURNAMENT_KO[s.kind]} · ${day + 1}일차`
}

export const dayAction = (kind: MyAction['kind'], position?: FieldPosition, family?: PitchFamily): MyAction =>
  kind === 'fielding' && position ? { kind, position } : kind === 'pitching' && family ? { kind, family } : { kind }

/** 루틴 선택지. 지금 고른 루틴은 못 하는 상태여도 남긴다(빠지면 select가 빈칸이 된다). */
export const routineKinds = (world: World, slot: 'gameDay' | 'offDay'): MyAction['kind'][] =>
  keysOf(ACTION_KO).filter(k => k === world.me.routine[slot].kind || validateAction(world, dayAction(k)) === null)

const CHOICE_TEXT = {
  option: '거절하면 계약이 만료됩니다(서비스 연차에 따라 FA, 연봉 조정, 재계약). 답하지 않고 넘기면 옵션 연봉이 시장 가치 이상일 때만 행사합니다.',
  optout: '행사하면 남은 계약을 버리고 FA가 됩니다. 답하지 않고 넘기면 계약을 유지합니다.',
  outright: '행사(아웃라이트 거부)하면 남은 계약이 사라집니다. FA가 되며, 어느 구단도 제안하지 않으면 미국 생활이 끝납니다. 답하지 않으면 마이너에 남습니다.',
  minorOptout: '행사(옵트아웃)하면 남은 계약이 사라집니다. FA가 되며, 어느 구단도 제안하지 않으면 미국 생활이 끝납니다. 답하지 않으면 계약을 유지합니다.',
  minorFA: '행사(FA 선언)하면 FA가 되며, 어느 구단도 제안하지 않으면 미국 생활이 끝납니다. 답하지 않으면 팀에 남습니다.',
  qo: '수락하면 1년 계약으로 남습니다. 거절하면 FA로 남고, 다른 팀과 계약하면 원소속팀이 보상 지명권을 받습니다.',
}

/** 답을 기다리는 계약 선택의 제목·결과 설명·수락 버튼 이름. 하루의 일정 항목과 계약 목록이 같이 쓴다. */
export function choiceView(world: World): { title: string; text: string; yes: string } | null {
  const choice = world.me.choice
  if (!choice) return null
  const option = world.status[world.me.playerId].contract?.option
  const title = choice.kind === 'option' && option ? `${OPTION_KO[option.by]}: 연봉 ${formatSalary(option.salaryK)}에 1년`
    : choice.kind === 'qo' ? `퀄리파잉 오퍼: 연봉 ${formatSalary(world.qoK)}에 1년`
    : { option: '옵션', optout: '옵트아웃', outright: '아웃라이트 거부', minorOptout: '마이너 계약 옵트아웃', minorFA: '마이너 FA' }[choice.kind]
  return { title, text: CHOICE_TEXT[choice.kind], yes: choice.kind === 'qo' ? '수락' : '행사' }
}

export const agendaLabel = (item: AgendaItem): string => item.from ? `${ROLE_KO[item.from]}: ${item.title}` : item.title

/** 투구 훈련 구종 계열 선택지(계열의 평균 숙련도를 같이 보인다). */
export const pitchFamilyOptions = (p: Player): [string, string][] => {
  const r = repertoireOf(p)
  return trainableFamilies(p).map((f): [string, string] => {
    const v = (Object.keys(r) as PitchType[]).filter(t => PITCH_INFO[t].family === f).map(t => r[t]!)
    return [f, `${FAMILY_KO[f]} (${gradeName(v.reduce((a, b) => a + b, 0) / v.length)})`]
  })
}

/** 수비 훈련 포지션 선택지. 투수처럼 수비 숙련도가 없으면 빈 목록. */
export const fieldingOptions = (p: Player, practice: FieldPosition[]): [string, string][] =>
  p.posSkill ? trainablePositions(p, practice).map((x): [string, string] => [x, `${POSITION_KO[x]} (${gradeName(p.posSkill![x])})`]) : []

export const ratingLabel = (r: Rating): string => RATING_KO[r]

/** 기록 화면의 능력치 표: 지금 값과 지난 시즌 끝·입단 때 대비 차이(기준이 없으면 -). */
export function ratingRows(world: World): [label: string, now: number, vsLast: string, vsStart: string, next: string][] {
  const diff = (now: number, base?: number) => base === undefined ? '-' : now > base ? `+${now - base}` : String(now - base)
  const last = world.me.seasons.at(-1)?.ratings, start = world.me.startRatings
  const prog = world.status[world.me.playerId].prog ?? {}
  const next = (x = 0) => (Math.abs(x) < 0.01 ? '-' : `${x > 0 ? '▲' : '▼'} ${Math.floor(Math.abs(x) * 100)}%`)
  return (Object.entries(myRatings(world)) as [Rating, number][]).map(([k, v]) => [ratingLabel(k), v, diff(v, last?.[k]), diff(v, start?.[k]), next(prog[k])])
}

/** 이적·계약 소식(소식함 이적시장 탭), 최신이 위. */
export const transferItems = (world: World) => world.news.filter(n => n.kind === 'transfer').reverse()

/** 이 연봉(만 달러) 이상의 계약은 큰 소식 */
const BIG_SALARY = 1000

function isBig(world: World, n: NewsItem): boolean {
  if (n.turning || n.text.includes(teamDisplayName(world.me.teamId, 'MLB'))) return true
  if (/↔|트레이드|계약 제안|계약 정산|이적 보상|^룰5 지명 (영입|이탈)|^국제 계약/.test(n.text)) return true
  return Number(n.text.match(/(?:연봉|연평균) (\d+)만 달러/)?.[1] ?? 0) >= BIG_SALARY
}

/** 이적시장 탭 카드(최신이 위). 큰 소식은 제목 없는 한 줄, 작은 소식은 같은 날(비시즌은 같은 주)끼리 "날짜자 이적 소식" 한 글로 묶고 유형은 줄에 남긴다. */
export function marketPosts(world: World): NewsItem[] {
  const items = transferItems(world), key = (n: NewsItem) => `${n.year}|${n.dayIndex}|${n.week}`
  const small = new Map<string, NewsItem[]>()
  for (const n of items) if (!isBig(world, n)) small.set(key(n), [...(small.get(key(n)) ?? []), n])
  const done = new Set<string>(), out: NewsItem[] = []
  for (const n of items) {
    if (isBig(world, n)) { out.push(n); continue }
    const k = key(n), g = small.get(k)!
    if (done.has(k)) continue
    done.add(k)
    if (g.length === 1) { out.push(n); continue }
    const { year, dayIndex, week } = n
    out.push({ year, dayIndex, ...(week !== undefined && { week }), kind: 'transfer',
      title: `${newsWhen(n)}자 이적 소식`, text: `이적 소식 ${g.length}건`, lines: g.map(x => x.tag && !x.text.startsWith(x.tag) ? `[${x.tag}] ${x.text}` : x.text),
      refs: Object.assign({}, ...g.map(x => x.refs ?? {})) })
  }
  return out
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토']
/** 소식 날짜. 비시즌은 주 단위("11월 2주"), 요일이 있으면 붙인다. 1~3월은 다음 해로 적는다. */
export function newsWhen(n: Pick<NewsItem, 'year' | 'dayIndex' | 'week' | 'weekday'>): string {
  if (n.week === undefined) return `${n.year}년 ${formatDate(n.dayIndex)}`
  const date = weekDate(n.week)
  return `${parseInt(date) < 4 ? n.year + 1 : n.year}년 ${date}${n.weekday === undefined ? '' : ` ${WEEKDAY_KO[n.weekday]}요일`}`
}

/** 소식함에 쌓이는 모든 소식(안 읽은 표시용): 이적시장, 사무국 */
type InboxTab = 'market' | 'office' | 'club'
const IN_TAB: Record<InboxTab, (n: NewsItem) => boolean> = { market: n => n.kind === 'transfer', office: n => n.kind === 'office', club: n => n.kind === 'club' }
const fresh = (world: World, ...tabs: InboxTab[]) => world.news.filter(n => !n.read && tabs.some(t => IN_TAB[t](n)))

/** 소식함 탭별 안 읽은 수 */
export const unreadTabs = (world: World) => ({ market: fresh(world, 'market').length, office: fresh(world, 'office').length, club: fresh(world, 'club').length })

/** 사이드바 뱃지 수. 하루는 소식이 아니라 답해야 하는 제안·선택을 센다. */
export const unread = (world: World) => ({
  inbox: fresh(world, 'market', 'office', 'club').length,
  day: world.me.retired ? 0 : world.me.talks.filter(t => t.state === 'open' || t.state === 'final').length + (world.me.choice ? 1 : 0),
})

/** 소식함에서 보고 있는 탭의 소식을 읽음으로 바꾼다. 바뀐 게 있으면 true. */
export function markRead(world: World, screen: string, tab: InboxTab): boolean {
  if (screen !== 'inbox') return false
  const items = fresh(world, tab)
  for (const n of items) n.read = true
  return items.length > 0
}

/** 선두와의 승차. 선두면 '-' */
export const gamesBehind = (lead: { w: number; l: number }, row: { w: number; l: number }): string => {
  const gb = (lead.w - row.w + row.l - lead.l) / 2
  return gb ? gb.toFixed(1) : '-'
}

export function standingsRows(world: World, level: Level, league: 'AL' | 'NL'): { teamId: string; team: string; w: number; l: number; pct: string }[] {
  return TEAMS.filter(t => t.league === league)
    .map(t => {
      const s = world.standings[clubKey(t.id, level)]
      const p = winPct(s)
      return { teamId: t.id, team: level === 'MLB' ? t.nameKo : teamDisplayName(t.id, level), w: s.w, l: s.l, p, pct: p >= 1 ? '1.000' : p.toFixed(3).replace(/^0/, '') }
    })
    .sort((a, b) => b.p - a.p || b.w - a.w)
    .map(({ teamId, team, w, l, pct }) => ({ teamId, team, w, l, pct }))
}

const NPC_ORDER: Exclude<NpcRole, 'agent'>[] = ['manager', 'coach', 'medical', 'front', 'media', 'analyst']
/** 기록 > 이력의 약력: 약력 문구가 있는 소식만, 오래된 것부터. 기사는 데뷔만 넣는다(첫 안타·시즌 기록까지 넣으면 표가 길어진다) */
export const careerLog = (world: World): NewsItem[] => world.news.filter(n => n.bio && (n.kind !== 'media' || n.bio.endsWith('데뷔')))
  .map(n => ({ ...n, text: n.bio!, tag: undefined }))
/** 기록 화면의 부상 이력: 날짜, 부상, 결장, 부상자 명단 */
export const injuryRows = (world: World): string[][] => (world.me.injuries ?? []).map(r => [`${r.year}년 ${formatDate(r.dayIndex)}`, injuryLabel(r), r.open ? '회복 중' : `${r.days}일`, r.il ? `${r.il}일 명단` : '－'])
/** 소식함 'MLB' 탭: MLB 사무국의 통보와 리그 소식 */
export const officeItems = (world: World): NewsItem[] => world.news.filter(n => n.kind === 'office').reverse()
/** 소식함 '구단' 탭: 내 구단의 월간 회의록 */
export const clubItems = (world: World): NewsItem[] => world.news.filter(n => n.kind === 'club').reverse()

/** 기사 게시글 카드의 글쓴이 */
export function tweetOf(world: World, item: NewsItem): { name: string; handle: string } {
  const by = item.by ?? { name: npcOf(world, 'media').name, team: world.me.teamId }
  return { name: by.name, handle: `@${by.team.toLowerCase()}_beat` }
}

/** 소식함의 NPC 표: 소속 팀 기준 5역할. 처음 보는 NPC는 이때 만들어진다. */
export function formatNpcRows(world: World): { key: NpcRole; role: string; name: string; trust: number | null; opinion: string | null }[] {
  if (inEvent(world)) return eventStaff(world).map(x => ({ key: x.key, role: ROLE_KO[x.key], name: x.name, trust: null, opinion: x.line }))
  // 기자·메디컬은 신뢰도가 없고 분석팀의 분석 활용도는 화면에 보이지 않는다(null)
  return NPC_ORDER.map(r => { const n = npcOf(world, r); return { key: r, role: ROLE_KO[r], name: n.name, trust: r === 'media' || r === 'analyst' || r === 'medical' ? null : Math.round(n.trust), opinion: opinionOf(world, r) } })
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

const PHASE_KO = { season: '정규시즌', postseason: '포스트시즌', offseason: '비시즌' } as const

/** 오늘 일정이 아직 없거나 이어 붙여야 하면 true. 하루 화면이 버튼 없이 바로 연다. */
export function needsOpenDay(world: World): boolean {
  if (world.me.retired) return false
  const a = world.agenda
  if (world.phase === 'offseason') {
    if (invitePending(world)) return !a || (a.stage === 'morning' && !a.items.some(i => i.ref === 'invite'))
    if (inEvent(world)) return !a
    return !a || (a.stage === 'morning' && a.week !== world.offseasonWeek)
  }
  // 계약 목록 등에서 아침의 선택에 이미 답했으면 나머지 일정을 이어 붙인다
  return !a || (a.stage === 'morning' && !a.planned && !currentItem(world))
}

/** 하루 화면 제목. 저녁에는 날짜가 이미 넘어갔을 수 있으니 일정의 날짜를 보여 준다.
 *  비시즌의 dayIndex는 시즌 마지막 날에 멈춰 있어 붙이지 않는다(3월 WBC 뒤에 10월로 돌아가 보인다). */
export function dayHeader(world: World): string {
  const evening = world.agenda?.stage === 'evening' ? world.agenda : null
  if (inEvent(world)) return intlHeader(world, evening?.intl)!
  const stage = world.phase === 'season' && inMinorPost(world) ? `${LEVEL_NAME_KO[world.me.level as Exclude<Level, 'MLB'>]} 포스트시즌` : PHASE_KO[world.phase]
  const phase = `${stage} · ${world.year}년`
  return world.phase === 'offseason' && (!evening || evening.week !== undefined) ? phase : `${formatDate(evening?.dayIndex ?? world.dayIndex)} · ${phase}`
}

/** 대회에 참가 중이면 그 나라. 이때 소속 표시는 구단 대신 대표팀이다 */
export const nationalTeam = (world: World): Nationality | null =>
  world.intl?.stage === 'play' ? world.players[world.me.playerId].nationality : null
export const nationalTeamName = (nation: Nationality): string => `${NATIONALITY_KO[nation]} 대표팀`

/** 첫 화면의 '이어하기' 옆에 보이는 저장 요약 */
export function saveSummary(world: World): { teamId: string; nation: Nationality | null; player: string; team: string; when: string } {
  const me = world.players[world.me.playerId]
  const day = world.agenda?.stage === 'evening' ? world.agenda.dayIndex : world.dayIndex
  const nation = nationalTeam(world)
  return {
    teamId: world.me.teamId,
    nation,
    player: `${me.name} (${posKo(me.position)}, ${me.age}세)`,
    team: world.me.retired ? '은퇴' : nation ? nationalTeamName(nation) : world.me.freeAgent ? 'FA' : teamDisplayName(world.me.teamId, world.me.level),
    when: world.phase === 'offseason' ? `${world.year}년 · 비시즌 ${world.offseasonWeek + 1}/${OFFSEASON.weeks}주` : `${world.year}년 ${formatDate(day)} · ${PHASE_KO[world.phase]}`,
  }
}

export const ACTION_KO: Record<MyAction['kind'], string> = {
  batting: '타격 훈련', fielding: '수비 훈련', conditioning: '컨디셔닝', pitching: '투구 훈련', rest: '휴식', allround: '종합 훈련',
}
export const AXIS_KO = { s1: '1축 · 유형', s2: '2축 · 경기 스타일', s3: '3축 · 승부 성향', s4: '4축 · 멘탈' } as const
export const AXIS5_KO = { bat: '5축 · 운동 능력', pitch: '5축 · 결정구' } as const
/** 하루 화면 알림 상자에 보일 것. 기사와 남의 일은 뺀다. */
export const dayNotices = (events: CareerEvent[]): CareerEvent[] => events.filter(e => !e.other && !(e.kind === 'news' && e.from === 'media'))

/** 빠르게 넘긴 뒤의 알림: 그동안 생긴 큰 일(소식함에 남는 것) 5건과 마지막 날 이벤트. 면담 대답·리그 소식은 뺀다. */
export const fastNotices = (world: World, before: ReadonlySet<NewsItem>, events: CareerEvent[], told: string[] = []): CareerEvent[] => {
  const news: CareerEvent[] = world.news.filter(n => n.turning && n.kind !== 'media' && !before.has(n) && !told.includes(n.text)).slice(-5).map(n => ({ kind: 'news', text: n.text }))
  return [...news, ...events.filter(e => !news.some(n => n.text === (e.news ?? e.text)))]
}

export const STOP_KO: Record<CareerEvent['kind'] | 'done', string> = {
  injury: '부상', recovered: '부상 회복', promotion: '승격', demotion: '강등', dfa: '40인에서 제외(DFA)', trade: '이적', allstar: '올스타 선정', postseason: '포스트시즌 진출',
  phase: '시즌 단계 변경', positionOffer: '포지션 제안', pitchOffer: '구종 제안', consent: '동의 요청', retired: '은퇴', news: '소식', npc: 'NPC 대사', offer: '계약 제안', usage: '기용', chat: '대화', done: '요청한 만큼 진행했습니다',
}

type RosterRow = { id: string; name: string; position: string; age: number; level: string; status: '현역' | 'IL' | '40인(마이너)'; serviceYears: number; optionsLeft: number }
/** 소속 팀 40인 명단 전부. 현역 → IL → 마이너 순, 같은 그룹 안에서는 overall 내림차순. */
export function rosterRows(world: World, teamId: string): RosterRow[] {
  const levelOf = (id: string) => LEVELS.find(l => world.clubs[clubKey(teamId, l)]?.includes(id))
  const rank = { '현역': 0, 'IL': 1, '40인(마이너)': 2 } as const
  return world.forty[teamId].map(id => {
    const p = world.players[id], st = world.status[id], lv = levelOf(id)
    const status: RosterRow['status'] = st.il ? 'IL' : lv === 'MLB' ? '현역' : '40인(마이너)'
    return { id, o: overall(p), row: { id, name: p.name, position: posKo(p.position), age: p.age, level: lv ? teamDisplayName(teamId, lv) : '-', status, serviceYears: serviceYears(st),
      optionsLeft: optionsLeft(st) } }
  }).sort((a, b) => rank[a.row.status] - rank[b.row.status] || b.o - a.o || (a.id < b.id ? -1 : 1)).map(x => x.row)
}

/** 선수단 화면 한 줄. 키·몸무게는 보여 주지 않는다 */
export type SquadPlayer = { id: string; number: number; name: string; nation: string; hand: string; position: string; age: number; ovr: number; health: string; deal: string }
export function squadPlayer(world: World, id: string): SquadPlayer {
  const p = world.players[id], st = world.status[id], c = st.contract
  const inForty = TEAMS.some(t => world.forty[t.id].includes(id))
  const hand = `${p.throws === 'R' ? '우' : '좌'}투${p.bats === 'R' ? '우' : p.bats === 'L' ? '좌' : '양'}타`
  const health = st.injury ? `${st.il ? 'IL · ' : ''}${st.injury.name} ${st.injury.daysLeft}일` : st.il ? 'IL' : ''
  const deal = inForty ? `${formatSalary(c?.salaryK ?? salaryOf(world, id))} · ${c?.yearsLeft ?? 1}년 남음` : `마이너 · ${minorContractOf(world, id).seasonsLeft}시즌 남음`
  return { id, number: shownNumber(world, id) ?? 0, name: p.name, nation: NATIONALITY_KO[p.nationality], hand, position: posKo(p.position), age: p.age, ovr: Math.round(overall(p)), health, deal }
}

export function serviceLabel(st: PlayerStatus): string {
  return `서비스 ${serviceYears(st)}년 ${st.mlbDays % SERVICE_DAYS_PER_YEAR}일 · 옵션 ${optionsLeft(st)}년 남음`
}

/** 연봉(천 달러) → 지금 단위의 금액 문구 */
export const formatSalary = (k: number): string => money(k)

export function recallLine(world: World, id: string): string {
  if (TEAMS.some(t => world.clubs[clubKey(t.id, 'MLB')].includes(id))) return ''
  const remaining = recallWait(world, id)
  if (!remaining) return ''
  const days = OPTION_RECALL_DAYS[world.players[id].position === 'P' ? 'pitcher' : 'hitter']
  return `MLB 승격 불가: 마이너 체류 ${days}일 필요 · ${remaining}일 남음`
}

export function formatEntry(e: Entry): string {
  if (e.kind === 'free') return `마이너 계약 입단 · ${MINOR_FA_SEASONS}시즌`
  if (e.kind === 'posting') return e.bonusK ? `포스팅 · 계약금 ${formatSalary(e.bonusK)}` : '포스팅 · 메이저 계약'
  if (e.kind === 'overseas') return `${leagueShort(e)} 출신 자유계약 · ${e.bonusK ? `계약금 ${formatSalary(e.bonusK)}` : '메이저 계약'}`
  const bonus = `계약금 ${formatSalary(e.bonusK)}`
  return `${e.kind === 'draft' ? `드래프트 ${e.round}라운드(전체 ${e.pick}순위)` : '국제 계약'} · ${bonus} · ${MINOR_FA_SEASONS}시즌`
}

const retainedText = (c: { retained?: { teamId: string; pct: number } }): string[] =>
  c.retained ? [`${teamDisplayName(c.retained.teamId, 'MLB')}가 연봉의 ${Math.round(c.retained.pct * 100)}% 부담`] : []

export function contractLine(world: World, id: string): string {
  const { contract: c, rule5 } = world.status[id]
  const tail = rule5 ? ['룰5 지명(시즌 내내 MLB)'] : []
  const inForty = TEAMS.some(t => world.forty[t.id].includes(id))
  if (!inForty && !c?.minor && (id !== world.me.playerId || !c)) {
    const mc = minorContractOf(world, id)
    const year = world.year + (world.phase === 'offseason' || mc.fortyYear === world.year ? 1 : 0) + mc.seasonsLeft - 1
    return mc.seasonsLeft ? `마이너 계약 · ${year}년까지 (남은 ${mc.seasonsLeft}시즌)` : '마이너 계약 만료'
  }
  if (c) {
    const { optOutAt, salaryK, yearsLeft, minor, retained, ...clauses } = c
    const optOutAfter = optOutAt === undefined ? 0 : yearsLeft - optOutAt
    return [inForty || !minor ? 'MLB 계약' : '마이너 계약', `연봉 ${formatSalary(salaryK)}`, `${yearsLeft}년 남음`, ...clauseParts({ ...clauses, optOutAfter }), ...retainedText(c), ...tail].join(' · ')
  }
  return ['MLB 계약', `최저 연봉 ${formatSalary(salaryOf(world, id))}`, ...tail].join(' · ')
}

/** 30개 구단의 연봉 총액·예산·사치세·여유. 총액 내림차순. */
export function payrollRows(world: World): { teamId: string; payroll: number; budget: number; tax: number; room: number }[] {
  return TEAMS.map(t => ({ teamId: t.id, payroll: payroll(world, t.id), budget: effectiveBudget(world, t.id), tax: cbtTax(world, t.id), room: payrollRoom(world, t.id) }))
    .sort((a, b) => b.payroll - a.payroll || (a.teamId < b.teamId ? -1 : 1))
}

/** FA 시장: 미계약 선수와 이번에 계약한 선수를 적정 연봉 높은 순으로 상위 limit명. from·to는 팀 id. */
/** FA 시장 표: 풀의 모든 미계약 선수와 이번 시장에서 계약한 선수(시장 가치 순). limit을 주면 앞에서 자른다. cut은 방출로 풀에 들어온 선수 */
export function faRows(world: World, limit?: number): { id: string; name: string; pos: Position; position: string; age: number; ovr: number; ask: number; from: string | null; to: string | null; terms: string | null; cut: boolean }[] {
  const signed = Object.keys(world.status).filter(id => world.status[id].faTo)
  const all = [...new Set([...world.freeAgents, ...signed])].filter(id => world.players[id]).map(id => ({ id, ask: marketValue(world, id) }))
    .sort((a, b) => b.ask - a.ask || (a.id < b.id ? -1 : 1))
  return (limit === undefined ? all : all.slice(0, limit))
    .map(({ id, ask }) => { const p = world.players[id], st = world.status[id]; return { id, name: p.name, pos: p.position, position: posKo(p.position), age: p.age, ovr: Math.round(overall(p)), ask,
      from: st.faFrom ?? null, to: st.faTo ?? null, terms: faTerms(st), cut: !!st.faCut } })
}

/** FA 시장에서 맺은 계약의 내용. 미계약이면 null. 계약 객체 없이 팀만 있으면 마이너 계약이다 */
const faTerms = ({ faTo, contract }: World['status'][string]): string | null => !faTo ? null : contract ? termsLine({ ...contract, years: contract.yearsLeft }) : '마이너 계약'

export const OPTION_KO = { club: '구단 옵션', player: '선수 옵션', mutual: '상호 옵션', vesting: '베스팅 옵션' } as const
export const INCENTIVE_KO: Record<Incentive['kind'], string> = { pa: '타석', ip: '이닝', g: '경기', allstar: '올스타', award: '수상' }
/** 성적 목표가 있는 인센티브인지(올스타·수상은 목표 없음). */
export const hasTarget = (kind: string): boolean => kind === 'pa' || kind === 'ip' || kind === 'g'

function clauseParts(c: Clauses): string[] {
  const i = c.incentive
  return [
    c.bonusK ? `계약금 ${formatSalary(c.bonusK)}` : '',
    c.deferPct ? `유예 ${Math.round(c.deferPct * 100)}%` : '',
    c.option ? OPTION_KO[c.option.by] + (c.option.vest ? `(마지막 해 ${INCENTIVE_KO[c.option.vest.kind]} ${c.option.vest.target} 이상)` : '') : '',
    c.optOutAfter && c.optOutAfter > 0 ? `옵트아웃(${c.optOutAfter}년 뒤)` : '',
    c.noTrade ? '트레이드 거부권' : '',
    c.noDemotion ? '강등 거부' : '',
    i ? `인센티브 ${INCENTIVE_KO[i.kind]}${hasTarget(i.kind) ? ` ${i.target}` : ''} → ${formatSalary(i.bonusK)}` : '',
  ].filter(Boolean)
}

export function termsLine(t: Terms): string {
  const { years, salaryK, minor, ...clauses } = t
  return [`${years}년`, `연 ${formatSalary(salaryK)}`, ...clauseParts(clauses), ...(minor ? ['마이너 계약'] : [])].join(' · ')
}

/** 조항 입력값(문자열). 금액은 만 달러, 유예는 %. */
export type ClauseDraft = {
  bonus: string; defer: string; option: string; optOut: string; noTrade: boolean; noDemotion: boolean
  incKind: string; incTarget: string; incBonus: string
  vestKind: string; vestTarget: string
}

/** 입력 초깃값. 역제안의 금액이 한도를 넘으면(clauseError) 한도로 내려 채운다. */
export function clauseDraft(t: Terms): ClauseDraft {
  const salaryK = Math.round(t.salaryK / 10) * 10 // 연봉 입력칸에 보이는 값(만 달러 단위)
  const money = (k: number, max: number) => String(Math.floor(Math.min(k, max) / 10))
  const i = t.incentive
  return {
    bonus: t.bonusK ? money(t.bonusK, salaryK * t.years) : '', defer: t.deferPct ? String(Math.round(t.deferPct * 100)) : '',
    option: t.option?.by ?? '', optOut: String(t.optOutAfter ?? 0), noTrade: !!t.noTrade, noDemotion: !!t.noDemotion,
    vestKind: t.option?.vest?.kind ?? 'g', vestTarget: t.option?.vest ? String(t.option.vest.target) : '',
    incKind: i?.kind ?? '', incTarget: i && hasTarget(i.kind) ? String(i.target) : '', incBonus: i ? money(i.bonusK, salaryK) : '',
  }
}

/** 입력값 → 요구 조건. 검증은 clauseError. 옵션 연도 연봉은 요청 연봉. */
export function draftTerms(d: ClauseDraft, salaryK: number, years: number): Terms {
  const k = (s: string) => Math.round(Number(s) * 10)
  const bonusK = k(d.bonus), deferPct = Number(d.defer) / 100, kind = d.incKind as Incentive['kind'] | ''
  return {
    years, salaryK,
    ...(bonusK !== 0 && { bonusK }),
    ...(deferPct !== 0 && { deferPct }),
    ...(d.option && { option: { by: d.option as keyof typeof OPTION_KO, salaryK,
      ...(d.option === 'vesting' && { vest: { kind: d.vestKind as 'pa' | 'ip' | 'g', target: Number(d.vestTarget) } }) } }),
    ...(d.optOut !== '0' && { optOutAfter: Number(d.optOut) }),
    ...(d.noTrade && { noTrade: true }),
    ...(d.noDemotion && { noDemotion: true }),
    ...(kind && { incentive: { kind, target: hasTarget(kind) ? Number(d.incTarget) : 1, bonusK: k(d.incBonus) } }),
  }
}

const TALK_KIND_KO: Record<Talk['kind'], string> = { arbitration: '연봉 조정', extension: '연장 계약', fa: 'FA 계약' }
const TALK_STATE_KO: Record<Talk['state'], string> = { open: '협상 중', final: '합의 (수락해야 계약)', agreed: '계약 완료', failed: '결렬' }

/** 시즌 중 FA 제안의 남은 답변 기한 */
function replyLeft(world: World, t: Talk): string {
  const left = (t.deadlineDay ?? 0) - absDay(world)
  return left > 0 ? `답변 기한 ${left}일 남음` : '오늘 답해야 합니다'
}

export function talkRows(world: World): { teamId: string; team: string; kind: string; terms: string; deadline: string; state: string }[] {
  return world.me.talks.map(t => ({
    teamId: t.teamId, team: teamDisplayName(t.teamId, 'MLB'), kind: TALK_KIND_KO[t.kind], terms: termsLine(t.terms),
    // 마감 없는 시즌 중 요청은 closeTalks가 1주(0부터)로 본다. 화면 주차는 1부터
    deadline: t.kind === 'fa' && t.deadlineWeek === null ? (world.phase === 'offseason' ? '서명해야 진행됩니다' : replyLeft(world, t)) : `비시즌 ${(t.deadlineWeek ?? 1) + 1}주차까지`, state: TALK_STATE_KO[t.state],
  }))
}

/** 하루 일정 아래의 계약 목록. 지금 처리 중인 일정 항목과 같은 것은 뺀다(내용 상자에 이미 있다).
 *  대기 중인 항목은 누를 수 없으니 여기에 남겨야 다른 제안과 비교할 수 있다. */
export function contractItems(world: World): { key: string; tag: string; label: string }[] {
  if (world.me.retired) return []
  const now = currentItem(world)
  const talks = world.me.talks.filter(t => (t.state === 'open' || t.state === 'final') && !(now?.kind === 'talk' && now.ref!.startsWith(`${world.year}:${t.teamId}:${t.kind}:`)))
    .map(t => ({ key: `talk:${t.teamId}`, tag: t.state === 'final' ? '합의' : '협상', label: `${teamDisplayName(t.teamId, 'MLB')} ${TALK_KIND_KO[t.kind]}` }))
  const choice = now?.kind === 'choice' ? null : choiceView(world)
  return [...talks, ...(choice ? [{ key: 'choice', tag: '선택', label: choice.title }] : [])]
}

type DayRow = { item: AgendaItem; label: string } | { key: string; tag: string; label: string }

/** 하루의 일정 목록 한 줄씩. 답할 수 있는 계약은 지금 처리 중인 것만 일정 항목으로, 나머지는 계약 줄로 한 번만 보인다. */
export function dayRows(world: World, items: AgendaItem[]): DayRow[] {
  const now = currentItem(world), choice = choiceView(world)
  const live = (i: AgendaItem): string | null => {
    if (i.kind === 'choice') return choice?.title ?? null
    if (i.kind !== 'talk') return null
    const t = world.me.talks.find(t => (t.state === 'open' || t.state === 'final') && i.ref!.startsWith(`${world.year}:${t.teamId}:${t.kind}:`))
    return t ? `${teamDisplayName(t.teamId, 'MLB')} ${TALK_KIND_KO[t.kind]}` : null
  }
  const own = items.filter(i => i === now || !live(i)).map(item => ({ item, label: live(item) ?? agendaLabel(item) }))
  // 계약 줄은 일정 맨 앞의 계약 항목들 뒤에 붙는다
  let lead = 0
  while (lead < own.length && (own[lead].item.kind === 'talk' || own[lead].item.kind === 'choice')) lead++
  return [...own.slice(0, lead), ...contractItems(world), ...own.slice(lead)]
}

export const STRATEGY_KO: Record<'' | 'extend' | 'market', string> = { '': '상황에 맞게', extend: '연장 계약 노리기', market: 'FA까지 가기' }

/** 에이전트 화면: 지금 단계가 주는 것. */
export function agentLines(tier: 0 | 1 | 2): [string, string][] {
  const t = AGENT_TIERS[tier], pct = (x: number) => Math.round(x * 100)
  return [
    ['구단 최대 금액', t.cap ? `+${pct(t.cap)}%` : '기본'],
    ['협상 결렬 위험', t.breakMult === 1 ? '기본' : `${pct(1 - t.breakMult)}% 낮음`],
    ['FA 제안 구단', `최대 ${FA_OFFERS_MAX + t.faOffers}곳`],
    ['내 가치 추정 오차', `최대 ±${pct((1 - t.skill) * AGENT_EVAL_SPREAD + 0.02)}%`],
    ['조항으로 깎이는 연봉', t.clauseOff ? `${pct(t.clauseOff)}% 덜` : '기본'],
    ['협상 중 신뢰 하락', t.trustOff ? `${pct(t.trustOff)}% 덜` : '기본'],
  ]
}

/** 다음 단계 조건. */
export function nextAgentLine(tier: 0 | 1 | 2): string {
  const next = AGENT_TIERS[tier + 1]
  return next ? `시장 가치가 ${formatSalary(next.minValueK)} 이상이면 다음 비시즌에 ${next.title} 에이전트가 맡습니다.` : '가장 높은 단계입니다.'
}

/** 자신감 다섯 단계와 칩 색. 폭과 남은 기간은 보여 주지 않는다. */
export function formLevel(world: World): { label: string; tone: 'best' | 'good' | 'normal' | 'bad' | 'worst' } {
  const st = world.status[world.me.playerId], d = streakOf(st)
  if (st.deep) return { label: '깊은 부진', tone: 'worst' }
  return d >= 4 ? { label: '최상', tone: 'best' } : d > 0 ? { label: '좋음', tone: 'good' } : d === 0 ? { label: '보통', tone: 'normal' }
    : { label: '부진', tone: 'bad' }
}

type Chip = { title: string; label: string; tone: string }
const ROLE_TONE: Record<Role, string> = { core: 'violet', ready: 'blue', prospect: 'green', specialist: 'gray' }
const PLAN_TONE: Record<Plan, string> = { play: 'green', develop: 'blue', convert: 'orange', rebuild: 'red' }
/** 기용 방침·육성 계획 칩 */
export const roleChips = (state: { role?: unknown; plan?: unknown; goal?: unknown; job?: string }, fill = false): Chip[] => fill ? filledChips(state) : [
  ...(state.role ? [{ title: '기용 방침', label: ROLE_NAME[state.role as Role], tone: ROLE_TONE[state.role as Role] }] : []),
  ...(state.plan ? [{ title: '육성 계획', label: PLAN_NAME[state.plan as Plan], tone: PLAN_TONE[state.plan as Plan] }] : []),
  ...(state.goal ? [{ title: '육성 목표', label: GOAL_NAME[state.goal as Goal], tone: 'gray' }] : []),
  ...(state.job ? [{ title: '보직', label: state.job, tone: 'blue' }] : []),
]
/** 하루 화면용: 칩 네 개를 늘 보인다. 아직 정해지지 않았거나 감독이 알리기 전이면 '-' */
const filledChips = (state: { role?: unknown; plan?: unknown; goal?: unknown; job?: string }): Chip[] => {
  const have = new Map(roleChips(state).map(c => [c.title, c]))
  return ['기용 방침', '육성 계획', '육성 목표', '보직'].map(title => have.get(title) ?? { title, label: '-', tone: 'gray' })
}

const HANDLE: Record<NpcRole, string> = { manager: 'skipper', coach: 'coach', medical: 'med', front: 'front', media: 'beat', agent: 'agent', analyst: 'data' }
/** 소식 카드의 글쓴이. 이적은 이적 속보, 사무국은 MLB 사무국, 내 선수 소식은 쓴 역할의 NPC(없으면 구단 공식 계정). */
export function authorOf(world: World, n: NewsItem): { name: string; handle: string; avatar: 'league' | 'team' | 'letter' } {
  if (n.kind === 'office') return { name: 'MLB 사무국', handle: '@mlb_office', avatar: 'league' }
  if (n.kind === 'transfer') return { name: '이적 속보', handle: '@transfer_wire', avatar: 'league' }
  if (!n.from && n.by?.team.startsWith('intl-')) {
    const nation = n.by.team.slice(5) as Nationality
    return { name: `${NATIONALITY_KO[nation]} 야구 대표팀`, handle: `@${nation.toLowerCase()}_baseball`, avatar: 'letter' }
  }
  if (n.kind === 'media') { const t = tweetOf(world, n); return { name: t.name, handle: t.handle, avatar: 'letter' } }
  if (n.from) {
    const who = n.by ?? { name: npcOf(world, n.from).name, team: world.me.teamId }
    return { name: `${ROLE_KO[n.from]} ${who.name}`, handle: `@${who.team.toLowerCase()}_${HANDLE[n.from]}`, avatar: 'letter' }
  }
  return { name: teamDisplayName(world.me.teamId, 'MLB'), handle: `@${world.me.teamId.toLowerCase()}`, avatar: 'team' }
}

/** 카드에 보여 줄 본문. 이적 유형이 문장 앞에 또 나오면 뗀다. */
export function bodyOf(n: NewsItem): string {
  const rest = n.tag && n.text.startsWith(n.tag) ? n.text.slice(n.tag.length).replace(/^[:\s]+/, '') : n.text
  return rest || n.text
}

/** 문장 속 선수 이름을 링크 조각으로 나눈다. 긴 이름부터 맞춘다. */
export function splitNames(text: string, refs?: Record<string, string>): (string | { name: string; id: string })[] {
  const names = Object.keys(refs ?? {}).filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length) return [text]
  const out: (string | { name: string; id: string })[] = []
  const re = new RegExp(names.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index))
    out.push({ name: m[0], id: refs![m[0]] })
    last = m.index! + m[0].length
  }
  return last < text.length ? [...out, text.slice(last)] : out
}

/** 선수 이름을 눌렀을 때 보여 주는 간단 정보. 세계에 없는 선수(대회용 임시 선수)는 null. */
export function playerInfo(world: World, id: string): { name: string; rows: [string, string][] } | null {
  const p = world.players[id], st = world.status[id]
  if (!p || !st) return null
  const club = Object.entries(world.clubs).find(([, ids]) => ids.includes(id))?.[0]
  const team = club ? (([t, l]) => teamDisplayName(t, l as Level))(club.split(':') as [string, string]) : world.freeAgents.includes(id) ? '무소속(FA)' : '무소속'
  const c = st.contract, onForty = TEAMS.some(t => world.forty[t.id].includes(id))
  const deal = c && onForty && !c.minor ? [`MLB 계약 · 연봉 ${formatSalary(c.salaryK)} · ${c.yearsLeft}년 남음`, ...retainedText(c)].join(' · ') : contractLine(world, id)
  const lines = levelStats(world, id)
  const cur = lines.find(r => r.level === world.played?.[id])?.stat ?? lines.at(-1)?.stat
  const last = world.recentYears?.find(a => a.year === world.year - 1)?.lines[id]?.at(-1)?.stat ?? world.lastStats?.[id]
  const s = cur?.g ? { year: world.year, line: cur } : last ? { year: world.year - 1, line: last } : null
  const record = s ? [`${s.year}년 ${s.line.g}경기`, ...keyStats(s.line, p.position === 'P')].join(' · ') : '기록 없음'
  const health = st.injury ? `${st.il ? '부상자 명단 · ' : ''}${st.injury.name} (약 ${st.injury.daysLeft}일)` : st.il ? '부상자 명단' : '정상'
  return { name: p.name, rows: [
    ['등번호', shownNumber(world, id) ? `${st.number}번` : '#'], ['포지션', posKo(p.position)], ['나이', `${p.age}세`], ['국적', NATIONALITY_KO[p.nationality]],
    ['체격', `${p.heightCm}cm · ${p.weightKg}kg`], ['투타', `${p.throws === 'L' ? '좌투' : '우투'}${p.bats === 'L' ? '좌타' : p.bats === 'S' ? '양타' : '우타'}`],
    ['소속', team], ['계약', deal], ['서비스', `${serviceYears(st)}년`], ['최근 성적', record], ['상태', health],
  ] }
}

/** 양수에 +를 붙인 고정 소수 */
export const signed = (x: number, digits: number): string => `${x > 0 ? '+' : ''}${x.toFixed(digits)}`

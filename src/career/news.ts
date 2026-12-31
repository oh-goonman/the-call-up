import { LEVEL_NAME_KO, TEAMS, teamDisplayName, teamById } from '../data/teams'
import { isTurning, type CareerEvent } from './events'
import { npcOf, type NpcRole } from '../npc/state'
import { LEVELS, type Level } from '../data/teams'
import { weekDate } from './agenda'
import { posKo } from './rules'
import { dateOfDay } from './schedule'
import { addNews, clubKey, newsDay, type Clauses, type Contract, type NewsItem, type World } from './world'
import { byId } from '../util'
import { mlbPct } from './standings'

const levelKo = (l: Level): string => (l === 'MLB' ? '메이저리그' : LEVEL_NAME_KO[l])

/** 내 이동·은퇴의 약력 문구. ''면 남기지 않고 undefined면 본문을 쓴다. 승격은 그 레벨에 처음 오를 때만 */
export function bioOf(world: World, kind: CareerEvent['kind'], text: string): string | undefined {
  const { me } = world, club = teamDisplayName(me.teamId, 'MLB')
  switch (kind) {
    case 'promotion': {
      const top = Math.max(me.peak ? LEVELS.indexOf(me.peak) : -1, ...(me.splits ?? []).map(s => LEVELS.indexOf(s.level)))
      if (LEVELS.indexOf(me.level) <= top) return ''
      me.peak = me.level
      return `${levelKo(me.level)} 첫 승격`
    }
    case 'trade': return text.startsWith('웨이버') ? `${club}로 이적 (웨이버)` : text.startsWith('룰5') ? `${club}로 이적 (룰5 지명)` : `${club}로 트레이드`
    case 'dfa': return '40인 명단 제외 (DFA)'
    case 'retired': return '미국 생활 마침'
    case 'demotion': case 'injury': case 'recovered': return ''
  }
}

/** 소식 제목에 쓰는 오늘 날짜. 시즌은 "2028년 6월 14일", 비시즌은 "2028년 11월 3주"(1~3월은 다음 해) */
function dateLabel(world: World): string {
  if (world.phase === 'offseason') {
    const d = weekDate(world.offseasonWeek)
    return `${parseInt(d) < 4 ? world.year + 1 : world.year}년 ${d}`
  }
  const { month, dom } = dateOfDay(newsDay(world))
  return `${world.year}년 ${month}월 ${dom}일`
}

/** 소식 본문에 나온 선수 이름 → id. 내 선수는 링크로 만들지 않는다. */
export function refsOf(world: World, ids: (string | undefined)[]): Record<string, string> {
  const refs: Record<string, string> = {}
  for (const id of ids) {
    const p = id ? world.players[id] : undefined
    if (p && id !== world.me.playerId) refs[p.name] = id!
  }
  return refs
}

/** 선수 id → 소속 구단 id(가 없으면 undefined) */
export function ownerMap(world: World): Map<string, string> {
  const m = new Map<string, string>()
  for (const [k, ids] of Object.entries(world.clubs)) for (const id of ids) m.set(id, k.split(':')[0])
  return m
}

export type Entry = { id: string; teamId: string; text: string }

/** 구단별 목록 글. 내 구단이 맨 위(없으면 "해당 없음")이고 나머지 구단은 접힌다. */
export function postByClub(world: World, title: string, entries: Entry[], extra: Partial<NewsItem> = {}): void {
  if (!entries.length) return
  const by = new Map<string, string[]>()
  for (const e of entries) by.set(e.teamId, [...(by.get(e.teamId) ?? []), e.text])
  const mine = world.me.teamId
  const heads = [mine, ...TEAMS.map(t => t.id).filter(id => id !== mine && by.has(id))]
  addNews(world, `총 ${entries.length}건 · 내 구단 ${by.get(mine)?.length ?? 0}건`, 'office', false, {
    title, groups: heads.map(id => ({ head: teamDisplayName(id, 'MLB'), lines: by.get(id) ?? ['해당 없음'] })),
    refs: refsOf(world, entries.map(e => e.id)), ...extra,
  })
}

export const playerLabel = (world: World, id: string): string => `${world.players[id].name} (${posKo(world.players[id].position)})`

/** 부상자 명단에 오르거나 돌아온 선수(processIL 결과)를 하루 한 글로 */
export function postIl(world: World, il: { placed: string[]; activated: string[] }): void {
  const owner = ownerMap(world)
  const entry = (id: string, text: string): Entry => ({ id, teamId: owner.get(id) ?? world.me.teamId, text })
  postByClub(world, `${dateLabel(world)}자 부상자 명단 등록/해제`, [
    ...il.placed.map(id => entry(id, `등록: ${playerLabel(world, id)} — ${world.status[id].injury?.name ?? '부상'}`)),
    ...il.activated.map(id => entry(id, `해제: ${playerLabel(world, id)}`)),
  ])
}

type MlbSnap = Record<string, { mlb: Set<string>; aaa: Set<string> }>
/** 하루가 시작될 때의 메이저·AAA 명단 */
export const snapMlb = (world: World): MlbSnap =>
  Object.fromEntries(TEAMS.map(t => [t.id, { mlb: new Set(world.clubs[clubKey(t.id, 'MLB')]), aaa: new Set(world.clubs[clubKey(t.id, 'AAA')]) }]))

/** 하루 전후 명단을 견줘 같은 구단의 AAA→메이저(콜업)와 메이저→AAA(강등)만 하루 한 글로 올린다. 트레이드·방출은 해당하지 않는다. */
export function postMoves(world: World, before: MlbSnap): void {
  const entries: Entry[] = [], downs: Entry[] = []
  for (const t of TEAMS) {
    const b = before[t.id], mlb = world.clubs[clubKey(t.id, 'MLB')], aaa = new Set(world.clubs[clubKey(t.id, 'AAA')])
    for (const id of mlb) if (!b.mlb.has(id) && b.aaa.has(id)) entries.push({ id, teamId: t.id, text: `콜업: ${playerLabel(world, id)}` })
    for (const id of b.mlb) if (!mlb.includes(id) && aaa.has(id)) downs.push({ id, teamId: t.id, text: `강등: ${playerLabel(world, id)}` })
  }
  postByClub(world, `${dateLabel(world)}자 메이저리그 콜업/강등`, [...entries, ...downs])
}

/** 월드시리즈가 끝나면 시즌 결과를 한 글로. 순위표는 내 리그가 위, 다른 리그는 접힌다. */
export function postSeasonResult(world: World): void {
  const ps = world.postseason
  if (!ps?.champion) return
  const name = (id: string) => teamDisplayName(id, 'MLB')
  const rows = (league: 'AL' | 'NL') => TEAMS.filter(t => t.league === league).map(t => t.id).sort((a, b) => mlbPct(world, b) - mlbPct(world, a) || byId(a, b))
  const record = (id: string) => { const s = world.standings[clubKey(id, 'MLB')]; return `${s.w}승 ${s.l}패` }
  const mine = world.me.teamId, myLeague = teamById(mine).league
  const champs = ps.series.filter(s => s.round === 'CS' && s.winner).map(s => `${s.league} 우승: ${name(s.winner!)}`)
  const table = (league: 'AL' | 'NL') => ({ head: `${league} 최종 순위`, lines: rows(league).map((id, i) => `${i + 1}위 ${name(id)} ${record(id)}`) })
  const order = myLeague === 'AL' ? (['AL', 'NL'] as const) : (['NL', 'AL'] as const)
  addNews(world, `${name(ps.champion)}가 월드시리즈에서 우승했습니다`, 'office', false, {
    title: `${world.year}시즌 결과`,
    lines: [`월드시리즈 우승: ${name(ps.champion)}`, ...champs, `내 구단 ${name(mine)}: ${record(mine)}, ${myLeague} ${rows(myLeague).indexOf(mine) + 1}위`],
    groups: order.map(table),
  })
}

/** 내 선수의 일을 소식과 이벤트로 함께 남기는 함수. 트레이드·DFA는 이적 소식(동의 요청은 일정에서만 보여 준다), 기사는 쓴 기자를 적는다 */
/** official은 이적시장에 싣는 공식 문구. text는 일정에서 그대로 보여 주는 통보다 */
export type Official = { text: string; refs?: Record<string, string> }
export type Note = (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from'], veto?: true, official?: Official) => void
export const noteInto = (world: World, events: CareerEvent[]): Note => (kind: CareerEvent['kind'], text: string, from?: CareerEvent['from'], veto?: true, official?: Official): void => {
  const news = official?.text ?? moveNews(world, kind, text), bio = veto ? undefined : bioOf(world, kind, text), moved = kind === 'trade' || kind === 'dfa'
  addNews(world, news, moved ? 'transfer' : from === 'media' ? 'media' : kind === 'recovered' ? 'mine' : undefined, !veto && isTurning(kind), {
    ...(moved ? { tag: kind === 'dfa' ? 'DFA' : '트레이드' } : kind === 'recovered' ? fromRole(world, 'medical') : undefined),
    ...(bio !== undefined && { bio }),
    ...(official?.refs && { refs: official.refs }),
  })
  if (from === 'media') world.news.at(-1)!.by = { name: npcOf(world, 'media').name, team: world.me.teamId }
  events.push({ kind, text, from, ...(veto && { veto }), ...(news !== text && { news }) })
}

/** 내 콜업·강등은 소식함에 기사 형식으로 남긴다(프런트 대사는 일정 화면과 대화에만). 다른 종류는 그대로 */
export function moveNews(world: World, kind: CareerEvent['kind'], text: string): string {
  if (kind !== 'promotion' && kind !== 'demotion') return text
  const { level, playerId } = world.me
  const why = text.startsWith('아웃라이트') ? ' (아웃라이트)' : text.startsWith('룰5') ? ' (룰5 복귀)' : ''
  return `${world.players[playerId].name}, ${level === 'MLB' ? '메이저리그' : LEVEL_NAME_KO[level]}로 ${kind === 'promotion' ? '승격' : '강등'}${why}`
}

/** 금액(천 달러) → '150만 달러', '1.2억 달러' */
export const total = (k: number): string => { const m = Math.round(k / 10); return m >= 10000 ? `${+(m / 10000).toFixed(1)}억 달러` : `${m}만 달러` }
const CLAUSE_KO: [(c: Clauses) => unknown, (c: Clauses) => string][] = [
  [c => c.optOutAfter || (c as Contract).optOutAt !== undefined, () => '옵트아웃'],
  [c => c.noTrade, () => '트레이드 거부권'],
  [c => c.option, c => `${{ club: '구단', player: '선수', mutual: '상호', vesting: '베스팅' }[c.option!.by]} 옵션`],
  [c => c.noDemotion, () => '강등 거부권'],
  [c => c.deferPct, () => '지급 유예'],
  [c => c.bonusK, () => '계약금'],
]
/** 큰 계약 소식에 쓰는 한 구절: 기간, 총액, 연평균 연봉과 주요 조항 두 개까지 */
export function dealText(years: number, c: Clauses & { salaryK: number }): string {
  const clauses = CLAUSE_KO.filter(([has]) => has(c)).slice(0, 2).map(([, t]) => t(c))
  return `${years}년 총 ${total(c.salaryK * years)}, 연평균 ${Math.round(c.salaryK / 10)}만 달러${clauses.length ? `, ${clauses.join('·')}` : ''}`
}

/** 소식 글쓴이: 그 역할의 지금 NPC. 팀을 옮겨도 쓴 사람이 유지되게 이름과 팀을 함께 적는다. */
export const fromRole = (world: World, role: NpcRole): Pick<NewsItem, 'from' | 'by'> => ({ from: role, by: { name: npcOf(world, role).name, team: world.me.teamId } })

import { merit, futureBonus, futureMerit, frontView } from './perf'
import { minorContractOf, renewMinorContract } from './minor-contract'
import { OPTION_ASSIGNMENTS_MAX, OPTION_RECALL_DAYS, youthBonus, DEBUT_BONUS } from './rules'
import { LEVELS, TEAMS } from '../data/teams'
import { ACTIVE_SIZE, OPTION_CONSENT_SERVICE, VETERAN_DFA_PERF, ARB_MIN_SERVICE, IL_LONG_DAYS, IL_MIN_DAYS, OPTION_MINOR_DAYS, OPTION_YEARS, PITCHER_COUNT, ROSTER_FORTY, SERVICE_DAYS_PER_YEAR, SUPER_TWO_SHARE } from './rules'
import { isPitcher, clubKey, clubOf, type PlayerStatus, type World } from './world'
import { byId } from '../util'
import { leanEvent } from './leanings'

/** 최근 1년에 이만큼 다치면 반복 부상으로 본다 */
const REPEAT_INJURIES = 3
export const serviceYears = (st: PlayerStatus): number => Math.floor(st.mlbDays / SERVICE_DAYS_PER_YEAR)
/** 슈퍼 투 기준선: 40인의 서비스 2년차 mlbDays 상위 22%의 마지막 값. 대상이 없으면 Infinity. */
export function superTwoCutoff(world: World): number {
  const days = TEAMS.flatMap(t => world.forty[t.id]).map(id => world.status[id]).filter(st => serviceYears(st) === ARB_MIN_SERVICE - 1)
    .map(st => st.mlbDays).sort((a, b) => b - a)
  return days[Math.ceil(days.length * SUPER_TWO_SHARE - 1e-9) - 1] ?? Infinity // 1e-9: 100 * 0.22 = 22.000000000000004
}

/** 연봉 조정 대상: 서비스 3년 이상이거나 슈퍼 투. 여러 명을 볼 때는 cutoff를 한 번만 구해 넘긴다. */
export function arbEligible(world: World, id: string, cutoff = superTwoCutoff(world)): boolean {
  const st = world.status[id], svc = serviceYears(st)
  return svc >= ARB_MIN_SERVICE || (svc === ARB_MIN_SERVICE - 1 && st.mlbDays >= cutoff)
}

export const optionsLeft = (st: PlayerStatus): number => OPTION_YEARS - st.optionsUsed

export function recallWait(world: World, id: string): number {
  const a = world.status[id].optionAssignment
  if (world.phase !== 'season' || !a || a.year !== world.year) return 0
  return Math.max(0, OPTION_RECALL_DAYS[world.players[id].position === 'P' ? 'pitcher' : 'hitter'] - (world.dayIndex - a.day))
}

export function recordOption(world: World, teamId: string, id: string): void {
  if (world.phase !== 'season' || !world.forty[teamId].includes(id)) return
  const a = world.status[id].optionAssignment
  world.status[id].optionAssignment = { year: world.year, count: (a?.year === world.year ? a.count : 0) + 1, day: world.dayIndex }
}

export function optionLimitReached(world: World, id: string): boolean {
  const a = world.status[id].optionAssignment
  return world.phase === 'season' && a?.year === world.year && a.count >= OPTION_ASSIGNMENTS_MAX
}

export const isActiveMlb = (world: World, id: string): boolean =>
  world.status[id].il === null && TEAMS.some(t => world.clubs[clubKey(t.id, 'MLB')].includes(id))

/** 40인에 넣는다. 꽉 찼으면 (MLB 클럽 소속 아님·내 선수 아님·평가(merit) 최저, 동률은 id 오름차순) 선수를 빼고 그 id를 돌려준다. */
export function addToForty(world: World, teamId: string, id: string): string | null {
  if (world.phase === 'season') minorContractOf(world, id).fortyYear = world.year
  const f = world.forty[teamId]
  if (f.includes(id)) return null
  let out: string | null = null
  if (f.length >= ROSTER_FORTY) {
    const mlb = new Set(world.clubs[clubKey(teamId, 'MLB')])
    const cands = f.filter(x => !mlb.has(x) && x !== world.me.playerId)
      .sort((a, b) => futureMerit(world, a, 'MLB') - futureMerit(world, b, 'MLB') || (a < b ? -1 : 1))
    if (cands.length) out = cands[0]
    else {
      // 40인이 모두 메이저 클럽(현역·10일 IL)이면, 가장 오래 빠질 IL 선수를 60일 IL로 옮겨 자리를 비운다(실제 구단도 그렇게 한다)
      const il = f.filter(x => mlb.has(x) && x !== world.me.playerId && world.status[x].il && !world.status[x].il!.long && world.status[x].injury)
        .sort((a, b) => world.status[b].injury!.daysLeft - world.status[a].injury!.daysLeft || (a < b ? -1 : 1))
      if (!il.length) throw new Error(`40인에서 뺄 선수가 없습니다: ${teamId}`)
      out = il[0]
      world.status[out].il!.long = true
    }
    f.splice(f.indexOf(out), 1)
  }
  f.push(id)
  return out
}

/** 서비스 연차가 차 마이너행을 거부할 수 있는 선수 */
export const mayRefuse = (st: PlayerStatus): boolean => serviceYears(st) >= OPTION_CONSENT_SERVICE
/** 거부하는 선수를 구단이 DFA할 만큼 성적이 나쁜가 */
export const badlyPlaying = (world: World, id: string): boolean => futureBonus(world, id, undefined, frontView(world, id)) <= VETERAN_DFA_PERF

type DemoteCheck = { ok: true } | { ok: false; reason: 'option' | 'clause' | 'rule5' | 'service' }

/** 내 선수를 마이너로 내릴 수 있는지. 40인 소속의 MLB 선수에게만 규칙이 적용된다. */
export function canSendDown(world: World, id: string): DemoteCheck {
  if (world.status[id].rule5) return { ok: false, reason: 'rule5' }
  const t = TEAMS.find(t => world.clubs[clubKey(t.id, 'MLB')].includes(id))
  if (!t || !world.forty[t.id].includes(id)) return { ok: true }
  const st = world.status[id]
  if (st.contract?.noDemotion) return { ok: false, reason: 'clause' }
  if (optionsLeft(st) <= 0 || optionLimitReached(world, id)) return { ok: false, reason: 'option' }
  if (mayRefuse(st)) return { ok: false, reason: 'service' }
  return { ok: true }
}

/** 구단 재편 뒤 40인을 클럽에 맞춘다: 없는 선수를 빼고 MLB 클럽 선수(60일 IL 제외)를 모두 넣는다. */
export function syncForty(world: World, teamId: string): void {
  world.forty[teamId] = world.forty[teamId].filter(id => world.players[id])
  for (const id of world.clubs[clubKey(teamId, 'MLB')]) if (!world.status[id].il?.long) addToForty(world, teamId, id)
}

export function removeFromForty(world: World, teamId: string, id: string): void {
  const f = world.forty[teamId], i = f.indexOf(id)
  if (i >= 0) {
    if (world.phase === 'season' && world.players[id]) minorContractOf(world, id).fortyYear = world.year
    f.splice(i, 1)
  }
}

/** 같은 레벨·같은 종류(야수는 포지션도 같음, anyPosition이면 무관)의 IL 아닌 두 선수의 자리를 맞바꾼다. */
export function swapPlayers(world: World, a: string, b: string, anyPosition = false): void {
  const ka = clubOf(world, a), kb = clubOf(world, b), pa = world.players[a], pb = world.players[b]
  const level = ka.slice(ka.lastIndexOf(':') + 1)
  const ok = a !== b && level === kb.slice(kb.lastIndexOf(':') + 1) && (pa.position === 'P') === (pb.position === 'P')
    && (anyPosition || pa.position === 'P' || pa.position === pb.position) && world.status[a].il === null && world.status[b].il === null
  if (!ok) throw new Error('교환할 수 없는 선수입니다')
  const A = world.clubs[ka], B = world.clubs[kb]
  const i = A.indexOf(a), j = B.indexOf(b)
  A[i] = b; B[j] = a
  const ta = ka.slice(0, ka.lastIndexOf(':')), tb = kb.slice(0, kb.lastIndexOf(':'))
  if (ta !== tb) {
    const fa = world.forty[ta].includes(a), fb = world.forty[tb].includes(b)
    removeFromForty(world, ta, a); removeFromForty(world, tb, b)
    if (fb || level === 'MLB') addToForty(world, tb, a)
    if (fa || level === 'MLB') addToForty(world, ta, b)
  }
  const mine = world.me.playerId === a ? tb : world.me.playerId === b ? ta : null
  if (mine !== null && mine !== world.me.teamId) { world.me.teamId = mine; world.me.teamSince = world.year + (world.phase === 'offseason' ? 1 : 0); world.me.pendingTrade = null } // 비시즌 이적은 다음 시즌부터 센다
}

/** 같은 구단의 MLB 선수 `down`과 AAA 선수 `up`의 자리를 맞바꾸고 `up`을 40인에 넣는다(`down`의 40인 소속은 그대로). */
export function exchangeMlbAaa(world: World, teamId: string, down: string, up: string): void {
  if (recallWait(world, up) > 0) throw new Error('마이너 체류 기간이 남아 있습니다')
  if (world.forty[teamId].includes(down) && optionLimitReached(world, down)) throw new Error('시즌 옵션 5회 한도에 도달했습니다')
  const mlb = world.clubs[clubKey(teamId, 'MLB')], aaa = world.clubs[clubKey(teamId, 'AAA')]
  addToForty(world, teamId, up) // 슬롯 교환 전에 넣어야 꽉 찼을 때 down이 밀려나지 않는다
  mlb[mlb.indexOf(down)] = up; aaa[aaa.indexOf(up)] = down
  recordOption(world, teamId, down)
  if (world.me.playerId === down) { world.me.level = 'AAA'; world.me.pendingConsent = null }
}

/** 명단 불변식 위반 목록. 비어 있어야 정상. */
export function rosterProblems(world: World): string[] {
  const out: string[] = []
  const seen = new Map<string, string>()
  for (const t of TEAMS) {
    const f = world.forty[t.id]
    if (f.length > ROSTER_FORTY) out.push(`${t.id}: 40인 명단이 ${f.length}명`)
    if (new Set(f).size !== f.length) out.push(`${t.id}: 40인 명단에 중복`)
    for (const id of f) if (!world.players[id]) out.push(`${t.id}: 40인 명단에 없는 선수 ${id}`)
    for (const lv of LEVELS) for (const id of world.clubs[clubKey(t.id, lv)]) {
      const prev = seen.get(id)
      if (prev) out.push(`${id}: 한 클럽에만 있어야 함 (${prev}, ${clubKey(t.id, lv)})`)
      seen.set(id, clubKey(t.id, lv))
    }
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    const active = mlb.filter(id => world.status[id]?.il === null)
    for (const id of active) if (!f.includes(id)) out.push(`${t.id}: MLB 선수 ${id}가 40인에 없음`)
    if (active.length !== ACTIVE_SIZE + (world.expanded ? 2 : 0)) out.push(`${t.id}: MLB 현역이 ${active.length}명`)
    for (const id of mlb) if (world.status[id]?.il?.long && f.includes(id)) out.push(`${t.id}: 60일 IL 선수 ${id}가 40인에 있음`)
  }
  const pool = new Set(world.freeAgents)
  if (pool.size !== world.freeAgents.length) out.push('자유계약 풀에 중복')
  for (const id of pool) {
    if (!world.players[id]) out.push(`자유계약 풀에 없는 선수 ${id}`)
    if (seen.has(id)) out.push(`${id}: 클럽과 풀 양쪽에 있음`)
  }
  const temps = new Set(world.intl?.temps)
  for (const id of Object.keys(world.players)) if (!seen.has(id) && !pool.has(id) && !temps.has(id)) out.push(`${id}: 클럽과 풀 어디에도 없음`)
  return out
}

/** 정규시즌 하루 끝: MLB 클럽(IL 포함) 선수는 서비스 일수, 40인의 마이너 선수는 마이너 일수를 센다. */
export function accrueDay(world: World): void {
  for (const t of TEAMS) {
    const f = new Set(world.forty[t.id])
    for (const lv of LEVELS) for (const id of world.clubs[clubKey(t.id, lv)]) {
      const st = world.status[id]
      if (f.has(id)) minorContractOf(world, id).fortyYear = world.year
      if (lv === 'MLB') { if (st.seasonMlbDays < SERVICE_DAYS_PER_YEAR) { st.mlbDays++; st.seasonMlbDays++ } }
      else if (f.has(id)) st.minorDays++
    }
  }
}

/** 시즌 끝: 마이너 20일 이상인 40인 선수의 옵션을 소진하고 시즌 누적값을 0으로 되돌린다. */
export function settleSeason(world: World): void {
  // shortcut: 시즌 끝 시점의 40인 소속만 보고 옵션을 판정(시즌 중 입·퇴단 이력 무시), 이력별 판정이 필요해지면 일별 기록으로 교체
  for (const t of TEAMS) for (const id of world.forty[t.id]) {
    const st = world.status[id]
    if (st.minorDays >= OPTION_MINOR_DAYS) st.optionsUsed = Math.min(OPTION_YEARS, st.optionsUsed + 1)
  }
  for (const st of Object.values(world.status)) {
    st.seasonMlbDays = 0; st.minorDays = 0
    if (st.seasonMlbAb) st.mlbAb = (st.mlbAb ?? 0) + st.seasonMlbAb
    if (st.seasonMlbOuts) st.mlbOuts = (st.mlbOuts ?? 0) + st.seasonMlbOuts
    delete st.seasonMlbAb; delete st.seasonMlbOuts
  }
}


/** 같은 종류의 부상 없는 마이너 최고 선수(웨이버 대기자 제외, 내 선수는 includeMe일 때 AAA에 있으면 포함)와 그 클럽. AAA부터 아래로(aaaOnly면 AAA만) 찾고, 야수는 `position`이 있으면 같은 포지션을 먼저 찾는다. */
export function bestMinor(world: World, teamId: string, pitcher: boolean, position?: string, aaaOnly = false, includeMe = false, injuryReplacement = false): { id: string; club: string[] } | null {
  const wait = new Set(world.waivers.map(w => w.id))
  for (const pos of position && !pitcher ? [position, null] : [null]) {
    for (const lv of [...LEVELS].reverse().slice(1, aaaOnly ? 2 : undefined)) {
      const club = world.clubs[clubKey(teamId, lv)]
      const cands = club.filter(id => isPitcher(world, id) === pitcher && (!pos || world.players[id].position === pos)
        && (id !== world.me.playerId || (includeMe && lv === 'AAA')) && !wait.has(id) && world.status[id].injury === null && (injuryReplacement || recallWait(world, id) === 0))
      const up = (id: string) => merit(world, id, 'MLB') + youthBonus(world.players[id].age) + (world.status[id].mlbDays === 0 ? DEBUT_BONUS : 0)   // 젊은 유망주와 데뷔 전 선수에게 기회를 더 준다
      if (cands.length) return { id: cands.reduce((a, b) => (up(b) > up(a) ? b : a)), club }
    }
  }
  return null
}

function moveClub(from: string[], to: string[], id: string): void {
  from.splice(from.indexOf(id), 1); to.push(id)
}

/** 마이너 클럽 한 종류(투수·야수)가 이 수보다 적으면 아래 레벨에서 채운다. 라인업 9명·로테이션과 불펜에 여유 둘 */
const MINOR_SIDE_MIN = 11

/** 콜업으로 마이너 클럽이 비면 바로 아래 레벨의 같은 종류 최고 선수를 올려 채우고, 그 아래도 같은 식으로 이어 채운다.
 *  대체 콜업과 9월 확대 명단은 자리를 맞바꾸지 않고 올리기만 해서, 부상자가 많은 시즌에는 AAA가 라인업을 못 짤 만큼 줄어든다 */
function refill(world: World, teamId: string, club: string[], pitcher: boolean): void {
  const lv = LEVELS.find(l => world.clubs[clubKey(teamId, l)] === club)
  const i = lv ? LEVELS.indexOf(lv) : -1
  if (i <= 0 || lv === 'MLB' || club.filter(id => isPitcher(world, id) === pitcher).length >= MINOR_SIDE_MIN) return
  const below = world.clubs[clubKey(teamId, LEVELS[i - 1])]
  const cands = below.filter(id => isPitcher(world, id) === pitcher && id !== world.me.playerId && !world.status[id].rule5)
  if (!cands.length) return
  moveClub(below, club, cands.reduce((a, b) => (merit(world, b) > merit(world, a) ? b : a)))
  refill(world, teamId, below, pitcher)
}

/** 마이너 클럽의 건강한 투수는 이만큼은 있어야 한다(선발 5 + 불펜 6) */
export const MINOR_HEALTHY_PITCHERS = 11
/** 위로 올려 보낼 때 아래 클럽에 남기는 건강한 투수. 루키 팀의 목표도 이 수다 */
const SOURCE_KEEP = 8

/** 시즌 중 매일: 부상·콜업으로 건강한 투수가 모자란 마이너 클럽을 위에서부터 채운다.
 *  바로 아래 레벨의 투수(건강한 투수가 SOURCE_KEEP보다 많을 때)와 자유계약 투수를 함께 놓고, 그 레벨에서의 평가에 어린 나이 가산점을 더해 가장 나은 선수를 고른다.
 *  자유계약 투수는 마이너 계약으로 받는다. 둘 다 없으면 그대로 둔다(경기에서 휴식이 덜 끝난 투수를 쓴다) */
export function fillMinorStaffs(world: World): void {
  const myId = world.me.playerId, wait = new Set(world.waivers.map(w => w.id))
  const fit = (id: string) => isPitcher(world, id) && !world.status[id].injury && world.status[id].il === null && !world.status[id].rehab
  const free = (id: string) => fit(id) && id !== myId && !wait.has(id) && !world.status[id].rule5
  const minors = LEVELS.slice(0, -1)
  for (const t of TEAMS) for (let i = minors.length - 1; i >= 0; i--) {
    const level = minors[i], club = world.clubs[clubKey(t.id, level)]
    const value = (id: string) => merit(world, id, level) + youthBonus(world.players[id].age)
    let need = (i > 0 ? MINOR_HEALTHY_PITCHERS : SOURCE_KEEP) - club.filter(fit).length
    for (; need > 0; need--) {
      const below = i > 0 ? world.clubs[clubKey(t.id, minors[i - 1])] : []
      const cands = [...(below.filter(fit).length > SOURCE_KEEP ? below.filter(free) : []), ...world.freeAgents.filter(free)]
      if (!cands.length) break
      const best = cands.reduce((a, b) => (value(b) > value(a) ? b : a))
      if (below.includes(best)) { moveClub(below, club, best); continue }
      moveClub(world.freeAgents, club, best)
      const st = world.status[best]
      st.contract = null; st.outrighted = false; st.faTo = t.id; delete st.faExit
      renewMinorContract(world, best, 1)
    }
  }
}

/** 9월 확장 로스터: 구단마다 마이너 최고 투수·야수를 1명씩 올린다. 올린 id를 world.expanded에 남긴다. */
export function expandRosters(world: World): string[] {
  const called: string[] = []
  for (const t of TEAMS) for (const pitcher of [true, false]) {
    const best = bestMinor(world, t.id, pitcher, undefined, false, true)
    if (!best || (best.id === world.me.playerId && world.me.freeAgent)) continue
    moveClub(best.club, world.clubs[clubKey(t.id, 'MLB')], best.id)
    refill(world, t.id, best.club, pitcher)
    const out = addToForty(world, t.id, best.id)
    if (out) (world.expandedOut ??= {})[best.id] = out
    if (best.id === world.me.playerId) world.me.level = 'MLB'
    called.push(best.id)
  }
  world.expanded = called
  return called
}

/** 포스트시즌 전: 구단마다 정원을 넘긴 종류(투수·야수)에서 1명씩 AAA로. 올린 선수가 아직 현역이면 그 선수, 아니면 최저(내 선수·룰5 제외). */
export function shrinkRosters(world: World): void {
  const up = world.expanded
  if (!up) return
  for (const t of TEAMS) for (const pitcher of [true, false]) {
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    const same = mlb.filter(id => world.status[id].il === null && isPitcher(world, id) === pitcher)
    if (same.length <= (pitcher ? PITCHER_COUNT : ACTIVE_SIZE - PITCHER_COUNT)) continue // 올릴 선수가 없던 종류
    const others = same.filter(id => id !== world.me.playerId && !world.status[id].rule5)
    const young = others.filter(id => !mayRefuse(world.status[id])), rest = young.length ? young : others
    const down = same.find(id => up.includes(id)) ?? rest.reduce((a, b) => (merit(world, b, 'MLB') < merit(world, a, 'MLB') ? b : a))
    moveClub(mlb, world.clubs[clubKey(t.id, 'AAA')], down)
    if (down === world.me.playerId) { world.me.level = 'AAA'; world.me.pendingConsent = null }
  }
  // 콜업에 40인 자리를 내준 선수는, 콜업 선수가 마이너로 돌아갔으면 자리를 돌려받는다(내 선수의 40인 자리는 그대로)
  for (const [id, out] of Object.entries(world.expandedOut ?? {})) {
    const t = TEAMS.find(t => world.forty[t.id].includes(id))?.id
    if (!t || id === world.me.playerId) continue
    const minors = LEVELS.slice(0, -1).flatMap(lv => world.clubs[clubKey(t, lv)])
    if (minors.includes(id) && minors.includes(out) && !world.forty[t].includes(out)) world.forty[t].splice(world.forty[t].indexOf(id), 1, out)
  }
  delete world.expandedOut
  delete world.expanded
}

/** 같은 종류의 부상 없는 마이너 최고 선수를 MLB 클럽으로 올리고 40인에 넣는다. */
function callUp(world: World, teamId: string, pitcher: boolean): string {
  const best = bestMinor(world, teamId, pitcher, undefined, false, !world.me.freeAgent, true)
  if (!best) throw new Error(`대체 콜업할 선수가 없습니다: ${teamId}`)
  moveClub(best.club, world.clubs[clubKey(teamId, 'MLB')], best.id)
  refill(world, teamId, best.club, pitcher)
  addToForty(world, teamId, best.id)
  if (best.id === world.me.playerId) world.me.level = 'MLB'
  return best.id
}

/** IL에서 돌아온 선수 대신 같은 종류의 비IL MLB 현역 중 평가(merit) 최저를 AAA로 보낸다(40인에는 남는다). */
function sendDown(world: World, teamId: string, back: string): string {
  const mlb = world.clubs[clubKey(teamId, 'MLB')], myId = world.me.playerId
  const same = mlb.filter(id => id !== back && world.status[id].il === null && isPitcher(world, id) === isPitcher(world, back))
  const free = same.filter(id => !world.status[id].rule5 && (id !== myId || canSendDown(world, id).ok)), cands = free.filter(id => canSendDown(world, id).ok)
  const low = (cands.length ? cands : free.length ? free : same).reduce((a, b) => (merit(world, b) < merit(world, a) ? b : a))
  moveClub(mlb, world.clubs[clubKey(teamId, 'AAA')], low)
  if (optionsLeft(world.status[low]) <= 0 || optionLimitReached(world, low) || mayRefuse(world.status[low])) {
    removeFromForty(world, teamId, low)
    world.waivers.push({ id: low, teamId, sinceDay: world.dayIndex })
  } else recordOption(world, teamId, low)
  if (low === myId) world.me.level = 'AAA'
  return low
}

function activate(world: World, teamId: string, id: string): string {
  const st = world.status[id]
  if (st.il!.long) { addToForty(world, teamId, id); leanEvent(world, id, 'returnLong') }
  st.il = null
  delete st.rehab
  return sendDown(world, teamId, id)
}

/** 정규시즌 하루 끝(medical 결정 반영 뒤): 등재→대체 콜업→복귀→내려보내기, 각각 선수 id 오름차순.
 *  mine은 그 때문에 내 선수의 레벨이 바뀐 경우다. other는 다쳤거나 돌아온 선수 */
export function processIL(world: World): { placed: string[]; activated: string[]; mine?: { up: boolean; other: string } } {
  const placed: string[] = [], activated: string[] = []
  const myId = world.me.playerId, level = world.me.level
  let mine: { up: boolean; other: string } | undefined
  for (const t of TEAMS) {
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    for (const id of [...mlb].sort(byId)) {
      const st = world.status[id]
      const minDays = isPitcher(world, id) ? IL_MIN_DAYS.pitcher : IL_MIN_DAYS.hitter
      if (st.il || !st.injury || st.injury.daysLeft < minDays) continue
      st.il = { sinceDay: world.dayIndex, minDays, long: st.injury.daysLeft >= IL_LONG_DAYS }
      if (st.il.long) leanEvent(world, id, 'longInjury')
      if ((st.hist?.length ?? 0) >= REPEAT_INJURIES) leanEvent(world, id, 'repeatInjury')
      if (st.il.long) removeFromForty(world, t.id, id)
      if (callUp(world, t.id, isPitcher(world, id)) === myId) mine = { up: true, other: id }
      placed.push(id)
    }
    for (const id of mlb.filter(x => world.status[x].il !== null).sort(byId)) {
      const st = world.status[id]
      if (st.injury !== null || st.rehab || world.dayIndex - st.il!.sinceDay < st.il!.minDays) continue
      if (activate(world, t.id, id) === myId) mine = { up: false, other: id }
      activated.push(id)
    }
  }
  // 같은 날 올라갔다 내려오면 바뀐 것이 없다
  return { placed, activated, ...(world.me.level !== level && { mine }) }
}

/** 시즌 끝: 모든 IL을 풀고, 콜업으로 늘어난 만큼 같은 종류 최저 선수를 AAA로 보내 MLB 클럽을 26명으로 되돌린다. */
export function clearIL(world: World): void {
  for (const t of TEAMS) {
    const mlb = world.clubs[clubKey(t.id, 'MLB')]
    for (const id of mlb.filter(x => world.status[x].il !== null).sort(byId)) activate(world, t.id, id)
  }
}

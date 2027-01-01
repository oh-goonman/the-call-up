import { futureMerit as merit } from './perf'
import { createRng, hashSeed } from '../sim/rng'
import { TEAMS, teamDisplayName } from '../data/teams'
import { defaultChoice, expireMine } from './choices'
import { releaseToPool } from './freeagents'
import { levelStats } from './level-stats'
import { marketValue } from './market'
import { fullSeason, qoAmount } from './qo'
import { ARB_FACTOR, ARB_MAX_K, ARB_MIN_SERVICE, FA_SERVICE_YEARS, MIN_SALARY_K, QO_ACCEPT_RATIO, QO_OFFER_RATIO } from './rules'
import { arbEligible, serviceYears, superTwoCutoff } from './roster'
import { addNews, clubKey, type World } from './world'
import { refsOf } from './news'
import { dealEvents, leanEvent, leaningsOf, RESIGN_BONUS } from './leanings'
import { isCore, resignPlayer } from './club-news'

interface ContractResult { renewed: string[]; arbitrated: string[]; nonTendered: string[]; freeAgents: string[] }

type Out = { id: string; salary: number; text: string }
const teamOf = (world: World, id: string) => TEAMS.find(t => world.forty[t.id].includes(id))?.id

function myNews(world: World, id: string): void {
  if (world.me.retired) return
  const c = world.status[id].contract!
  addNews(world, `${world.players[id].name} 선수가 연봉 ${Math.round(c.salaryK / 10)}만 달러에 ${c.yearsLeft}년 계약했습니다`, 'transfer', true,
    { tag: '재계약', bio: `재계약 (${c.yearsLeft}년, 연 ${Math.round(c.salaryK / 10)}만 달러)` })
}

/** 내 구단 선수의 재계약 기사(FA 자격 재계약·QO 수락·구단 핵심 선수) */
const resignNote = (world: World, team: string, id: string): void => { if (team === world.me.teamId) resignPlayer(world, id) }

function release(world: World, r: ContractResult, out: Out[], id: string, team: string, salary: number, kind: string): void {
  releaseToPool(world, team, id)
  if (kind === 'FA' && team === world.me.teamId) world.status[id].faExit = true   // 재계약하지 못하고 FA로 나간 내 구단 선수
  if (kind === '논텐더') world.status[id].faCut = true
  leanEvent(world, id, kind === '논텐더' ? 'release' : 'renewFail')   // 논텐더는 구단의 방출, 만료 FA는 재계약 결렬
  r.freeAgents.push(id)
  out.push({ id, salary, text: `방출: ${teamDisplayName(team, 'MLB')} — ${world.players[id].name} (${kind})` })
}

/** 올해 메이저에서 쌓은 타석·이닝·경기 수 */
function majorTotal(world: World, id: string, kind: 'pa' | 'ip' | 'g'): number {
  const s = levelStats(world, id).find(r => r.level === 'MLB')?.stat
  return !s ? 0 : kind === 'pa' ? s.bat.pa : kind === 'ip' ? s.pitch.outs / 3 : s.g
}

/** 내 선수는 40인 밖이어도 정산한다. 옵트아웃·옵션은 선택지가 된다. */
export function settleMine(world: World, r: ContractResult, id: string): void {
  const st = world.status[id], c = st.contract!
  if (--c.yearsLeft > 0) {
    if (c.yearsLeft === c.optOutAt && !world.me.retired) world.me.choice ??= { kind: 'optout' } // 웨이버 정산의 outright 선택이 먼저다
    return
  }
  const option = world.me.retired ? undefined : c.option
  // 베스팅 조건을 채웠으면 시장 가치와 상관없이 보장된다. 그 밖의 구단·상호 옵션(못 채운 베스팅 포함)은 시장 가치가 옵션 연봉 이상일 때만 구단이 원한다
  const vested = !!option?.vest && option.by === 'vesting' && majorTotal(world, id, option.vest.kind) >= option.vest.target
  if (option && (vested || option.by === 'player' || marketValue(world, id) >= option.salaryK)) {
    const kept = { ...(c.noTrade && { noTrade: true }), ...(c.noDemotion && { noDemotion: true }) }
    if (option.by === 'club' || option.by === 'vesting') { st.contract = { salaryK: option.salaryK, yearsLeft: 1, ...kept }; myNews(world, id) }
    else {
      const pending = world.me.choice
      st.contract = { salaryK: c.salaryK, yearsLeft: 1, option, ...kept }; world.me.choice = { kind: 'option' }
      // outright 답을 기다리는 중이면 옵션은 바로 기본값으로 끝내고 outright 선택을 남긴다(FA가 되면 사라진다)
      if (pending) { defaultChoice(world); if (!world.me.freeAgent) world.me.choice = pending }
    }
    return
  }
  const team = teamOf(world, id), wasFree = world.me.freeAgent
  const how = expireMine(world)
  // 내 퀄리파잉 오퍼. qoFrom은 제시할 때 달아, 답하지 않고 서명해도 거절과 같다
  if (how === 'freeAgent' && !wasFree && !world.me.retired && team && serviceYears(st) >= FA_SERVICE_YEARS && !st.qoUsed && fullSeason(world, id, team) && marketValue(world, id) >= world.qoK * QO_OFFER_RATIO) {
    offerQo(world, team)
  }
  if (how === 'renewed') { r.renewed.push(id); myNews(world, id) }
  else if (how === 'arbitration') r.arbitrated.push(id)
}

export function offerQo(world: World, team: string): void {
  const st = world.status[world.me.playerId]
  st.qoUsed = true; st.qoFrom = team
  world.me.choice = { kind: 'qo' }
}

/** 40인 선수 한 명의 계약을 한 해 줄이고, 만료되면 서비스 연차에 따라 갱신·조정·논텐더·FA로 처리한다 */
function settleOne(world: World, r: ContractResult, out: Out[], id: string, team: string, superTwo: number): void {
  const st = world.status[id], mine = id === world.me.playerId, svc = serviceYears(st)
  const set = (salaryK: number, yearsLeft: number) => { st.contract = { salaryK, yearsLeft } }
  if (!st.contract || !arbEligible(world, id, superTwo)) {
    const expired = !!st.contract // 계약 없이 채워지는 경우는 재계약이 아니다
    if (st.contract && --st.contract.yearsLeft > 0) return
    set(MIN_SALARY_K + 40 * svc, 1)
    if (expired) { r.renewed.push(id); if (isCore(world, team, id)) resignNote(world, team, id) }
    if (mine) myNews(world, id)
    return
  }
  if (--st.contract.yearsLeft > 0) return
  const old = st.contract.salaryK, mv = marketValue(world, id)
  if (svc < FA_SERVICE_YEARS) {
    if (mv < old * 0.5) { r.nonTendered.push(id); release(world, r, out, id, team, old, '논텐더'); return }
    set(Math.max(old, Math.min(ARB_MAX_K, Math.round(mv * ARB_FACTOR[Math.max(0, svc - ARB_MIN_SERVICE)]))), 1); r.arbitrated.push(id)
    if (isCore(world, team, id)) resignNote(world, team, id)
    return
  }
  const pitcher = world.players[id].position === 'P'
  const mates = world.clubs[clubKey(team, 'MLB')].filter(q => (world.players[q].position === 'P') === pitcher)
  const better = mates.filter(q => merit(world, q) > merit(world, id)).length
  const rng = createRng(hashSeed(world.seed, 'resign', id, world.year))
  if (rng.next() < Math.min(0.95, (better < mates.length / 2 ? 0.7 : 0.25) + (mine ? 0 : RESIGN_BONUS[leaningsOf(world, id).loyalty]))) { const years = 1 + Math.floor(rng.next() * 5); set(mv, years); dealEvents(world, id, mv, years); r.renewed.push(id); resignNote(world, team, id); return }
  const offer = !st.qoUsed && fullSeason(world, id, team) && mv >= world.qoK * QO_OFFER_RATIO
  if (offer) st.qoUsed = true
  if (offer && mv < world.qoK * QO_ACCEPT_RATIO) { set(world.qoK, 1); r.renewed.push(id); resignNote(world, team, id); return }
  release(world, r, out, id, team, old, 'FA')
  if (offer) st.qoFrom = team
}

/** 40인 선수의 계약을 한 해 줄이고, 만료되면 서비스 연차에 따라 갱신·조정·논텐더·FA로 처리한다(내 선수는 방출 없음). */
export function settleContracts(world: World): ContractResult {
  world.qoK = qoAmount(world) // 계약을 바꾸기 전의 연봉으로 정한다
  for (const st of Object.values(world.status)) { delete st.faTo; delete st.faCut } // 새 FA 시장: 지난 계약과 방출 표시는 표에서 내린다
  const r: ContractResult = { renewed: [], arbitrated: [], nonTendered: [], freeAgents: [] }
  const out: Out[] = []
  const done = new Set<string>()
  const pending = () => TEAMS.flatMap(t => world.forty[t.id]).filter(id => !done.has(id)).sort()
  const superTwo = superTwoCutoff(world) // 방출로 40인이 바뀌기 전에 한 번만
  const myId = world.me.playerId
  if (world.status[myId].contract) { done.add(myId); settleMine(world, r, myId) }

  for (let ids = pending(); ids.length; ids = pending()) {
    for (const id of ids) {
      done.add(id)
      const team = teamOf(world, id)
      if (!team) continue // 앞선 방출 연쇄로 이미 40인에서 빠짐
      settleOne(world, r, out, id, team, superTwo)
    }
  }
  out.sort((a, b) => a.salary - b.salary || (a.id < b.id ? -1 : 1)) // 화면은 최신이 위라 고액 선수가 맨 위에 온다
  for (const o of out) addNews(world, o.text, 'transfer', false, { tag: '방출', refs: refsOf(world, [o.id]) })
  return r
}

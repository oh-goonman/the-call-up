import { renewMinorContract } from './minor-contract'
import { futureMerit as merit } from './perf'
import { LEVELS, teamDisplayName, type Level } from '../data/teams'
import { addRookie } from './growth'
import { settleQo } from './qo'
import { addToForty, removeFromForty, recallWait } from './roster'
import { isPitcher, addNews, clubKey, worldRng, type Contract, type World } from './world'
import { dealText, refsOf } from './news'
import { rememberTeam, thanksPlayer, welcomePlayer } from './club-news'


/** `lv`의 한 단계 아래부터 내려가며 같은 종류(야수는 같은 포지션 우선)의 부상 없는 최고 선수(내 선수·웨이버 대기자 제외)를 찾는다. */
function bestBelow(world: World, teamId: string, lv: number, pitcher: boolean, position: string): { id: string; level: number } | null {
  const wait = new Set(world.waivers.map(w => w.id))
  for (let l = lv - 1; l >= 0; l--) {
    const ok = world.clubs[clubKey(teamId, LEVELS[l])].filter(id => isPitcher(world, id) === pitcher && id !== world.me.playerId && !wait.has(id) && world.status[id].injury === null && (LEVELS[lv] !== 'MLB' || recallWait(world, id) === 0))
    for (const c of pitcher ? [ok] : [ok.filter(id => world.players[id].position === position), ok]) {
      if (c.length) return { id: c.reduce((a, b) => (merit(world, b, LEVELS[lv]) > merit(world, a, LEVELS[lv]) ? b : a)), level: l }
    }
  }
  return null
}

/** 선수를 클럽·40인·웨이버에서 빼 자유계약 풀로 보내고, 빈 자리를 아래 레벨에서 연쇄로 메운다(맨 아래는 ROK 신인). */
export function releaseToPool(world: World, teamId: string, id: string): void {
  if (id === world.me.playerId) throw new Error('내 선수는 방출할 수 없습니다')
  const lv = LEVELS.findIndex(l => world.clubs[clubKey(teamId, l)].includes(id))
  if (lv < 0) throw new Error(`${teamId} 클럽에 없는 선수입니다: ${id}`)
  const p = world.players[id], st = world.status[id]
  const wasIl = st.il !== null
  const club = world.clubs[clubKey(teamId, LEVELS[lv])]
  club.splice(club.indexOf(id), 1)
  removeFromForty(world, teamId, id)
  world.waivers = world.waivers.filter(w => w.id !== id)
  st.il = null; st.contract = null; delete st.rule5
  st.faFrom = teamId; delete st.faTo
  rememberTeam(world, id, teamId)
  world.freeAgents.push(id)
  if (!wasIl) fillHole(world, teamId, lv, p.position) // IL 자리는 현역 26명에 영향이 없다
}

/** 레벨 `lv` 클럽에 생긴 빈 자리를 아래 레벨에서 연쇄로 메운다(맨 아래는 ROK 신인). */
function fillHole(world: World, teamId: string, lv: number, position: string): void {
  const pitcher = position === 'P', rng = worldRng(world)
  for (let to = lv; to >= 0; ) {
    if (to === 0) { addRookie(world, rng, teamId, position as never); return }
    const up = bestBelow(world, teamId, to, pitcher, position)
    if (!up) throw new Error(`연쇄로 올릴 선수가 없습니다: ${teamId}`)
    const from = world.clubs[clubKey(teamId, LEVELS[up.level])]
    from.splice(from.indexOf(up.id), 1)
    world.clubs[clubKey(teamId, LEVELS[to])].push(up.id)
    if (LEVELS[to] === 'MLB') addToForty(world, teamId, up.id)
    to = up.level
  }
}

/**
 * 선수 한 명을 다른 팀으로 보낸다(웨이버 청구·다대다 트레이드의 바탕). 선수는 자기 레벨 그대로 받는 팀에 들어가고,
 * 받는 팀은 같은 레벨·같은 종류의 `out`(기본은 가장 약한 선수)을 방출해 FA 풀로 보낸다. 보내는 팀의 빈 자리는 아래에서 메운다.
 * 칸 수는 두 팀 모두 그대로다.
 */
export function giftPlayer(world: World, from: string, id: string, to: string, out?: string, onForty?: boolean): string {
  const lv = LEVELS.findIndex(l => world.clubs[clubKey(from, l)].includes(id))
  if (lv < 0 || world.status[id].il) throw new Error('보낼 수 없는 선수입니다')
  const level = LEVELS[lv], p = world.players[id]
  const gone = out ?? replaceable(world, to, p.position, level)
  const target = world.clubs[clubKey(to, level)], i = gone ? target.indexOf(gone) : -1
  if (!gone || i < 0 || gone === world.me.playerId) throw new Error('받을 자리가 없습니다')
  const src = world.clubs[clubKey(from, level)], wasForty = world.forty[from].includes(id)
  rememberTeam(world, id, from)
  src.splice(src.indexOf(id), 1)
  removeFromForty(world, from, id)
  fillHole(world, from, lv, p.position)
  target[i] = id
  removeFromForty(world, to, gone)
  const so = world.status[gone]
  so.il = null; so.contract = null; delete so.rule5; so.faFrom = to; delete so.faTo; so.faCut = true
  world.waivers = world.waivers.filter(w => w.id !== gone)
  world.freeAgents.push(gone)
  if (onForty ?? (wasForty || level === 'MLB')) addToForty(world, to, id) // 40인 선수와 메이저 선수는 받는 팀의 40인에 들어간다
  if (world.me.playerId === id) { world.me.teamId = to; world.me.teamSince = world.year + (world.phase === 'offseason' ? 1 : 0); world.me.pendingTrade = null }
  return gone
}

/** 웨이버 청구: 청구 팀이 같은 종류의 약한 AAA 선수 `out`을 방출하고 그 자리에 `id`를 넣는다. */
export const claimPlayer = (world: World, from: string, id: string, claimant: string, out: string): void => { giftPlayer(world, from, id, claimant, out, true) }

/** 영입으로 나갈 선수: 같은 종류(야수는 같은 포지션) 비IL·비내 선수 중 평가(merit) 최저(동률 id). `level`을 주면 그 레벨 클럽에서만 찾는다. */
export function replaceable(world: World, teamId: string, position: string, level?: Level, skip: Set<string> = new Set()): string | null {
  const cands = (level ? [level] : LEVELS).flatMap(l => world.clubs[clubKey(teamId, l)]).filter(id => {
    const q = world.players[id]
    return id !== world.me.playerId && !skip.has(id) && world.status[id].il === null && !world.status[id].rule5 && (position === 'P' ? q.position === 'P' : q.position === position)
  })
  return cands.length ? cands.reduce((a, b) => (merit(world, b, 'MLB') < merit(world, a, 'MLB') || (merit(world, b, 'MLB') === merit(world, a, 'MLB') && b < a) ? b : a)) : null
}

/** 풀의 선수를 영입한다: `replaceable`이 고른 선수를 대체하고 그 선수는 풀로 보낸다. 계약 null은 기본(마이너) 계약. */
export function signFreeAgent(world: World, teamId: string, faId: string, contract: Contract | null, level?: Level): { released: string } {
  if (!world.freeAgents.includes(faId) || faId === world.me.playerId) throw new Error(`영입할 수 없는 선수입니다: ${faId}`)
  const out = replaceable(world, teamId, world.players[faId].position, level)
  if (!out) throw new Error(`대체할 선수가 없습니다: ${teamId}`)
  for (const l of LEVELS) { const c = world.clubs[clubKey(teamId, l)], i = c.indexOf(out); if (i >= 0) c[i] = faId }
  const f = world.forty[teamId], i = f.indexOf(out)
  if (i >= 0) {
    f[i] = faId
    addNews(world, `방출: ${teamDisplayName(teamId, 'MLB')} — ${world.players[out].name}`, 'transfer', false, { tag: '방출', refs: refsOf(world, [out]) })
  }
  world.waivers = world.waivers.filter(w => w.id !== out)
  world.freeAgents.splice(world.freeAgents.indexOf(faId), 1); world.freeAgents.push(out)
  const so = world.status[out], sf = world.status[faId]
  so.contract = null; sf.contract = contract; sf.outrighted = false
  if (!contract || contract.minor) renewMinorContract(world, faId, contract?.yearsLeft ?? 1)
  so.faFrom = teamId; delete so.faTo; so.faCut = true; sf.faTo = teamId
  rememberTeam(world, out, teamId)
  // 내 구단과의 계약이 끝나 FA로 나갔던 선수가 다른 구단과 계약하면 감사, 내 구단으로 돌아오면 환영
  const exited = sf.faExit && sf.faFrom === world.me.teamId
  delete sf.faExit
  const posted = sf.posted === world.year
  if (contract && posted && teamId === world.me.teamId) welcomePlayer(world, faId, '포스팅')   // 포스팅 영입은 마이너 계약이어도 쓴다
  else if (contract && !contract.minor) { if (teamId === world.me.teamId) welcomePlayer(world, faId, 'FA'); else if (exited) thanksPlayer(world, faId, 'FA', teamId) }
  if (contract) { // 마이너 흡수는 소식도 보상도 없다
    const kind = posted ? '포스팅 계약' : 'FA 계약'   // 올겨울 해외에서 공시된 선수
    addNews(world, `${kind}: ${teamDisplayName(teamId, 'MLB')} — ${world.players[faId].name} (${dealText(contract.yearsLeft, contract)})`, 'transfer', false,
      { tag: kind, refs: refsOf(world, [faId]) })
    settleQo(world, faId, teamId, contract.salaryK * contract.yearsLeft)
  }
  return { released: out }
}

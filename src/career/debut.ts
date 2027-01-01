import { LEVELS, LEVEL_NAME_KO, teamDisplayName } from '../data/teams'
import { settleMyOrder } from './batting-order'
import { orderRole } from './job'
import { NAMES } from '../data/names'
import { npcOf } from '../npc/state'
import { createRng, hashSeed, pick } from '../sim/rng'
import { BATTER_STYLES, PITCHER_STYLES } from '../sim/styles'
import type { Player } from '../sim/types'
import { queueChat, type Chat } from './chat'
import { check, withChecks } from './checks'
import { lines, RATING_KO } from './decisions'
import { absDay } from './form'
import { LEVEL_MEAN } from './generate'
import { aimAsChosen, canStretch, chooseGoal, GOAL_NAME, judgeAim, nextGoal, specialty, toolGap, widenGoal, type Goal } from './goal'
import { setGoal } from './positions'
import { rotationOf } from './lineup'
import { overall } from './overall'
import { mgrLevel as levelPerfBonus, mgrMerit as merit, mgrEval as evalBonus, mgrFuture as futureBonus, mgrPerf as perfBonus, managerView, statAt } from './perf'
import { careerFacts } from './notice-reason'
import { actualShare, expectedShare, shareRole } from './level-goals'
import { activeRole, type Plan, type Role, type RoleState, type Why } from './role'
import { BACKUP_GAP, MID_REVIEW, POSITION_KO } from './rules'
import { weakestRatings } from './training'
import { clubKey, isPro, leagueShort, type World } from './world'

type Reason = 'debut' | 'season' | 'moved' | 'promoted' | 'demoted' | 'waiver' | 'injury' | 'slump' | 'review' | 'manager'
type Verdict = { role: Role; plan: Plan }
const v = (role: Role, plan: Plan): Verdict => ({ role, plan })

const YOUNG = 23, VETERAN = 33, OLD = 36
const GREAT = 6            // 레벨 평균 + 성적 보정이 이만큼이고 그 자리 1위면 전력 핵심
const PERF_POINTS = 1.5    // 성적 점수(−4~4) 1점이 능력치 몇 점인가. 표본이 적으면 점수가 0에 가깝다
const DOMINANT = 2
const TOP_ROUND = 3, BIG_BONUS_K = 1000

const mates = (world: World) => world.clubs[clubKey(world.me.teamId, world.me.level)]
  .filter(id => id !== world.me.playerId && world.status[id].il === null).map(id => world.players[id])
  .filter(x => x.position === world.players[world.me.playerId].position).sort((a, b) => merit(world, b.id) - merit(world, a.id))

/** 판정에 쓰는 목표. 첫 면담은 목표를 정하기 전이라, 투수는 곧 정해질 보직(지망이 있으면 그 판단)을 미리 본다 */
const goalOf = (world: World): Goal | undefined => world.me.goal
  ?? (world.players[world.me.playerId].position !== 'P' ? undefined : world.me.aim ? judgeAim(world, world.me.aim).goal : chooseGoal(world))
/** 면담에서 견주는 경쟁자: 야수는 같은 포지션 1위, 선발로 키우는 투수는 선발진, 불펜으로 키우는 투수는 선발진 밖의 상위 다섯 */
function rivalsOf(world: World, goal = goalOf(world)) {
  const { me } = world, p = world.players[me.playerId], isP = p.position === 'P'
  const pen = isP && goal === 'reliever'
  const rotation = isP ? rotationOf(world, world.clubs[clubKey(me.teamId, me.level)], p.id) : []
  return pen ? mates(world).filter(x => !rotation.includes(x) && !world.status[x.id].injury).slice(0, 5) : isP ? rotation : mates(world).slice(0, 1)
}
/** 경쟁자들의 평균 평가 이상이면 리그 평균에 못 미쳐도 그 팀에서는 쓸 만한 선수다 */
function beatsRivals(world: World): boolean {
  const rivals = rivalsOf(world)
  return rivals.length > 0 && merit(world, world.me.playerId) >= rivals.reduce((a, x) => a + merit(world, x.id), 0) / rivals.length
}
/** 떠난 레벨에서 성적 때문에 내려왔는가: 어느 정도 뛰었고(시즌 중 평가 표본의 절반) 성적이 나빴다.
 *  확장 엔트리가 끝났거나 부상자가 돌아와 자리를 비워 준 것처럼 잠깐 올라갔다 내려온 것은 아니다 */
function poorStint(world: World): boolean {
  const { me } = world, from = me.role?.level, isP = world.players[me.playerId].position === 'P'
  if (!from) return false
  const s = statAt(world, me.playerId, from)
  const enough = !!s && (isP ? s.pitch.outs >= MID_REVIEW.minOuts / 2 : s.bat.pa >= MID_REVIEW.minPA / 2)
  return enough && perfBonus(world, me.playerId, from) <= -MID_REVIEW.proof
}

/** 면담 판정과 그 근거(많아야 셋). 근거는 판정이 갈린 그 자리에서 함께 정한다 */
type Judged = [Verdict, string]

/** 실력 판정의 근거: 레벨 평균, 경쟁자 평가, 그리고 결과를 가른 조건(note). note가 없으면 종합과 평가의 엇갈림을 알린다 */
function compared(world: World, strength: number, score: number | null, note = ''): string {
  const { me } = world, p = world.players[me.playerId]
  const level = me.level === 'MLB' ? '메이저' : LEVEL_NAME_KO[me.level], mine = score === null ? '종합' : '성적을 반영한 실력'
  const first = score !== null && strength >= GREAT ? check('✓', `${mine}이 ${level} 평균을 크게 웃돎`)
    : check(strength >= 0 ? '✓' : '✕', `${mine}이 ${level} 평균${strength >= 0 ? ' 이상' : '보다 낮음'}`)

  const rivals = rivalsOf(world), avg = (f: (x: (typeof rivals)[number]) => number) => rivals.reduce((a, x) => a + f(x), 0) / rivals.length
  const name = p.position === 'P' ? `${goalOf(world) === 'reliever' ? '불펜' : '선발'} 경쟁자 평균` : rivals[0]?.name
  const above = rivals.length > 0 && merit(world, p.id) >= avg(x => merit(world, x.id))
  const versus = rivals.length ? check(above ? '✓' : '✕', `성적 등을 더한 평가가 ${name}${above ? ' 이상' : '보다 낮음'}`) : check('·', '같은 자리에 경쟁자가 없음')
  // 화면의 종합 순서와 평가 순서가 엇갈리면 그 사실을 함께 말한다
  const higher = rivals.length > 0 && Math.round(overall(p)) > Math.round(avg(overall))
  return withChecks(first, versus, note || (!above && higher ? check('✓', `종합은 ${name}보다 높음`) : careerCheck(world)))
}

/** 평가에 크게 작용한 경력 항목 하나(감독의 눈). 없으면 빈 글 */
function careerCheck(world: World): string {
  const fact = careerFacts(world, managerView(world, world.me.playerId))[0]
  return fact ? check(fact.side === 'up' ? '✓' : '✕', fact.text) : ''
}

/** 첫 입단은 보여 준 것이 없으니 입단 방식·나이·능력치로만 본다. 전력 핵심은 없다 */
function judgeDebut(world: World): Judged {
  const { entry, playerId, level } = world.me, p = world.players[playerId], good = overall(p) >= LEVEL_MEAN[level] || beatsRivals(world)   // 그 뒤 면담과 같은 기준
  const out = (role: Role, plan: Plan, note = ''): Judged => [v(role, plan), compared(world, overall(p) - LEVEL_MEAN[level], null, note)]
  if (entry.kind === 'draft') {
    const top = entry.round <= TOP_ROUND
    if (p.age <= 20) {
      const note = check('·', '20세 이하 신인은 즉시전력감으로 보지 않음')
      return top ? out('prospect', 'develop', note) : good ? out('prospect', 'play', note) : out('specialist', 'develop', note)
    }
    if (good) return out('ready', 'play')
    return top ? out('prospect', 'develop', check('✓', '상위 라운드 지명')) : out('specialist', 'convert')
  }
  if (entry.kind === 'intl') {
    if (p.age <= 18) {
      if (entry.bonusK >= BIG_BONUS_K) return out('prospect', 'develop', check('·', '큰 계약금을 받은 18세 이하 신인'))
      const note = check('·', '18세 이하 신인은 즉시전력감으로 보지 않음')
      return good ? out('prospect', 'play', note) : out('specialist', 'develop', note)
    }
    if (good) return out('ready', 'play')
    return p.age <= 22 ? out('prospect', 'develop', check('·', '22세 이하라 유망주로 봄')) : out('specialist', 'convert')
  }
  if (isPro(entry)) return good ? out('ready', 'play') : out('specialist', 'play') // 프로에서 온 선수는 자리를 바꾸게 하지 않는다
  return good ? out('ready', 'play') : p.age < 30 ? out('specialist', 'convert') : out('specialist', 'play')
}

/** 겪은 일이 먼저, 그다음 노쇠·자리, 마지막이 나이와 실력(성적 포함). 겪은 일로 정해진 판정은 그 일이 근거다 */
function planFor(world: World, reason: Reason): Judged {
  if (reason === 'debut') return judgeDebut(world)
  const { me } = world, p = world.players[me.playerId], st = world.status[me.playerId], prev = me.role?.role
  const score = reason === 'review' || reason === 'slump' ? evalBonus(world) : futureBonus(world, p.id), strength = overall(p) - LEVEL_MEAN[me.level] + PERF_POINTS * score
  const rival = mates(world)[0], good = strength >= 0 || beatsRivals(world), young = p.age <= YOUNG
  const great = strength >= GREAT && (!rival || merit(world, p.id) >= merit(world, rival.id))
  const blocked = p.position !== 'P' && !!rival && merit(world, rival.id) - merit(world, p.id) > BACKUP_GAP
  const out = (role: Role, plan: Plan, note = ''): Judged => [v(role, plan), compared(world, strength, score, note)]
  const asProspect = () => (young ? check('·', `${YOUNG}세 이하라 유망주로 봄`) : '')

  if (reason === 'injury') {   // 노장은 한 단계 내린다
    const was = prev ?? (good ? 'ready' : young ? 'prospect' : 'specialist'), role = p.age >= OLD ? (was === 'core' ? 'ready' : 'specialist') : was
    return [v(role, 'rebuild'), check('✕', '부상에서 복귀')]
  }
  if (reason === 'waiver') {
    const outrighted = !!st.outrighted && me.role?.teamId === me.teamId
    return [v(outrighted ? 'specialist' : good ? 'ready' : young ? 'prospect' : 'specialist', 'rebuild'), check('✕', outrighted ? '40인 명단에서 아웃라이트' : '웨이버를 거쳐 합류')]
  }
  // 성적 때문에 내려왔을 때만 재정비다. 그 밖의 강등(확장 엔트리 종료·자리 정리)은 새 레벨에서 평소대로 본다
  if (reason === 'demoted' && poorStint(world)) return [v(prev === 'core' ? 'ready' : prev === 'ready' ? (young ? 'prospect' : 'specialist') : prev ?? 'specialist', 'rebuild'), check('✕', '지난 레벨에서 성적 부진')]
  if (reason === 'slump') {
    const why = check('✕', '최근 성적 부진')
    if (prev === 'specialist') return [v('specialist', 'convert'), why]
    return [v(prev === 'core' ? 'ready' : prev === 'prospect' || young ? 'prospect' : 'specialist', 'rebuild'), why]
  }
  if (st.rule5) return [v('specialist', 'play'), check('·', '룰5 지명 선수')]
  if (p.age >= VETERAN) return great ? out('core', 'play') : good ? out('ready', 'play') : out('specialist', 'convert')   // 못 미치면 불펜·유틸리티로 수명을 늘린다
  if (great) return out('core', 'play')
  if (reason === 'promoted' && me.level === 'MLB' && st.mlbDays < 10 && !good) return out(young ? 'prospect' : 'specialist', 'play', asProspect())
  if (reason === 'promoted' && me.level !== 'MLB' && score >= DOMINANT) return out('ready', 'play', check('✓', '성적이 뛰어남'))
  if (good) return blocked ? out('ready', 'convert') : out('ready', 'play')
  return young ? out('prospect', 'develop', asProspect()) : p.age < 30 ? out('specialist', 'convert') : out('specialist', 'play')
}
const RANK: Record<Role, number> = { specialist: 0, prospect: 1, ready: 2, core: 3 }
const shareNote = (world: World, up: boolean): string => up ? check('✓', '이 레벨에서 선발로 자주 쓸 자리가 있음')
  : expectedShare(world).best ? check('·', '이 레벨은 선수를 키우는 데 무게를 둠')
    : check('✕', '같은 자리에 선발로 먼저 쓸 선수가 있음')

/**
 * 계획은 겪은 일과 실력으로 정하고, 역할은 실제 기용 비율에서 정한다(level-goals의 예상 몫).
 * 첫 입단에는 전력 핵심이 없고, 어린 신인은 유망주로 시작한다. 정해진 역할과 어긋나는 근거는 뺀다.
 */
export function decide(world: World, reason: Reason): Judged {
  const [verdict, checks] = planFor(world, reason)
  let role = shareRole(world)
  if (reason === 'debut') {
    const { entry, playerId } = world.me, age = world.players[playerId].age
    const raw = (entry.kind === 'draft' && age <= 20) || (entry.kind === 'intl' && age <= 18)
    if (raw && (role === 'core' || role === 'ready')) role = 'prospect'
    else if (role === 'core') role = 'ready'
  }
  const kept = checks.split('\n').filter(x => role === 'prospect' || (!x.includes('유망주로 봄') && !x.includes('즉시전력감으로 보지 않음')))
  // 실력 판정과 실제 기용 몫이 갈리면 그 까닭을 근거에 남긴다(근거는 많아야 셋)
  const note = role === verdict.role || reason === 'debut' ? '' : shareNote(world, RANK[role] > RANK[verdict.role])
  // 셋째 근거(성적 등)가 있으면 경쟁자 비교 줄 대신 남긴다
  return [{ ...verdict, role }, note ? withChecks(kept[0] ?? '', kept[2] ?? kept[1] ?? '', note) : kept.join('\n')]
}
export const judge = (world: World, reason: Reason): Verdict => decide(world, reason)[0]

/** 시즌 중 재평가의 근거: 면담을 잡은 까닭 */
function midChecks(world: World, why: Why, up = false): string {
  if (why === 'usage') return up ? check('✓', '선발로 나가는 일이 늘어남') : check('✕', '선발로 나가는 일이 줄어듦')
  const score = sampled(world) ? evalBonus(world) : 0
  return why === 'hot' ? check('✓', '한 달 넘게 좋은 성적') : why === 'cold' ? check('✕', '한 달 넘게 성적 부진')
    : why === 'calm' ? check('·', '성적 흐름이 평소로 돌아옴') : why === 'open' ? check('✓', '더 나은 경쟁자가 없어짐')
    : why === 'crowded' ? check('✕', '더 나은 경쟁자가 생김')
    : score >= MID_REVIEW.proof ? check('✓', '전반기 성적이 좋음') : score <= -MID_REVIEW.proof ? check('✕', '전반기 성적이 부진') : check('·', '전반기 성적은 평소 수준')
}

/** 성적 흐름: 호조 1, 부진 −1, 그 사이 0 */
function trendOf(world: World): number {
  const score = evalBonus(world)
  return score >= MID_REVIEW.hot ? 1 : score <= MID_REVIEW.cold ? -1 : 0
}
/** 내 자리: 나보다 나은 경쟁자(투수는 선발 다섯 자리를 채울 만큼)가 있으면 1 */
function standingOf(world: World): number {
  const p = world.players[world.me.playerId], better = mates(world).filter(x => merit(world, x.id) > merit(world, p.id)).length
  return Number(better >= (p.position === 'P' ? 5 : 1))
}

/** 올 시즌 성적을 평가할 만큼 뛰었는지 */
function sampled(world: World): boolean {
  const s = statAt(world, world.me.playerId, world.me.level)
  return !!s && (world.players[world.me.playerId].position === 'P' ? s.pitch.outs >= MID_REVIEW.minOuts : s.bat.pa >= MID_REVIEW.minPA)
}

/** 시즌 중 평가. 진로를 바꾸는 얘기는 비시즌·이적 면담에서만 꺼낸다 */
function judgeMid(world: World, why: Why, prev: RoleState): Verdict {
  const cold = trendOf(world) < 0
  const judged = judge(world, why === 'cold' ? 'slump' : 'review'), { role } = judged
  let { plan } = judged
  if (why === 'usage') return { role, plan: prev.plan }
  const up = sampled(world) && evalBonus(world) >= MID_REVIEW.proof
  if (why === 'open' && role !== 'core') plan = 'play'
  else if (plan === 'play' && prev.plan !== 'play' && !up) plan = prev.plan === 'rebuild' ? 'develop' : prev.plan
  if (plan === 'convert') plan = cold ? 'rebuild' : prev.plan
  return { role, plan }
}

/**
 * 정규시즌의 하루가 끝날 때 부른다. 전반기 결산(half)이거나 흐름·자리가 한동안 달라져 있고, 새 평가가 지금과 다르면
 * 다음 아침의 면담(me.due)을 잡는다.
 */
export function midReview(world: World, half: boolean): void {
  const { me } = world, role = activeRole(world)
  if (!role || me.due || me.metTeam !== me.teamId || world.status[me.playerId].injury || me.chats?.some(c => c.topic === 'meet.team')) return
  const today = absDay(world), trend = trendOf(world), standing = standingOf(world)
  const club = clubKey(me.teamId, me.level), old = me.drift?.club === club ? me.drift : undefined
  me.drift = { club, trend, trendDay: old?.trend === trend ? old.trendDay : today, standing, standingDay: old?.standing === standing ? old.standingDay : today }
  // 방침만 있는 예전 저장은 지금을 기준으로 삼는다
  role.day ??= today; role.trend ??= trend; role.standing ??= standing
  const share = shareRole(world)
  const usage = actualShare(world) !== null && share !== role.role
  let why: Why | null = half ? 'half'
    : trend !== role.trend && today - me.drift.trendDay >= MID_REVIEW.formDays ? (trend > 0 ? 'hot' : trend < 0 ? 'cold' : 'calm')
    : standing !== role.standing && today - me.drift.standingDay >= MID_REVIEW.standingDays ? (standing ? 'crowded' : 'open')
    : usage ? 'usage'
    : null
  // 자리 사정은 표본 없이도 알 수 있지만, 성적으로 하는 평가는 뛴 만큼 쌓여야 한다. 모자라면 기용 변화만 본다
  if (why && why !== 'open' && why !== 'crowded' && why !== 'usage' && !sampled(world)) why = usage ? 'usage' : null
  // 횟수를 다 써도 백업을 벗어나거나 백업이 되는 기용 변화는 다시 알린다(주전끼리의 오르내림은 되풀이하지 않는다)
  if ((role.mid ?? 0) >= MID_REVIEW.max) why = usage && (role.role === 'specialist' || share === 'specialist') ? 'usage' : null
  if (!why || today - role.day < MID_REVIEW.holdDays) return
  role.trend = trend; role.standing = standing
  const next = judgeMid(world, why, role)
  if (next.role === role.role && next.plan === role.plan) return
  // 흐름의 근거와 역할 변화의 방향이 갈릴 수 있으니 몫 이유를 덧붙인다
  const up = RANK[next.role] > RANK[role.role]
  const moved = next.role === role.role || why === 'usage' ? '' : shareNote(world, up)
  me.due = { ...next, why, line: lines.review(why), checks: withChecks(midChecks(world, why, up), moved) }
}

/** 면담을 다시 할 까닭. 없으면 null */
export function reviewReason(world: World): Reason | null {
  const { me } = world, role = me.role
  if (world.status[me.playerId].injury) return null // 돌아온 뒤에 한다
  if (!role) return me.review ? 'season' : null
  if (me.setback) return me.setback
  if (role.year !== world.year) return 'season'
  const step = LEVELS.indexOf(me.level) - LEVELS.indexOf(role.level)
  if (step) return step > 0 ? 'promoted' : 'demoted'
  return me.due ? 'review' : null
}

/** 구단이 어떻게 왔는지에 맞춘 감독의 첫마디. 내 소식의 문구로 가른다 */
function greeting(world: World): string {
  const recent = world.news.slice(-30).map(n => n.text)
  const name = world.players[world.me.playerId].name
  if (recent.some(t => t.includes(' ↔ ') && t.includes(name))) return '먼 길 오느라 수고했습니다.'
  if (recent.some(t => t.includes('계약했습니다') && t.includes(teamDisplayName(world.me.teamId, 'MLB')))) return '우리를 선택해 줘서 고맙습니다.'
  return '여기서 다시 시작합시다.'
}

/** 감독 면담: 방침과 계획을 정해 알려 준다. hello를 주면 그 말로 시작한다 */
export function queueMeeting(world: World, reason: Reason, hello = greeting(world)): Chat[] {
  const { me } = world, p = world.players[me.playerId], isP = p.position === 'P'
  const due = reason === 'review' ? me.due : undefined, old = me.role
  // 방침·목표를 바꾸기 전에 본다
  const [verdict, checks]: Judged = due ? [v(due.role, due.plan), due.checks ?? ''] : decide(world, reason)
  const mid = (old?.year === world.year ? old.mid ?? 0 : 0) + Number(!!due)
  me.role = { ...verdict, teamId: me.teamId, level: me.level, year: world.year, day: absDay(world), trend: trendOf(world), standing: standingOf(world), ...(mid && { mid }) }
  delete me.setback; delete me.review; delete me.due

  // 육성 목표는 지금 자리의 전문에서 시작하고, 넓히거나 바꾸는 것은 진로 재설계로 알린다
  // 새 게임의 지망이 있으면 감독이 받아들이거나 다른 길을 정해 바로 목표로 삼는다
  const first = !me.goal, ahead = mates(world)[0]
  const aim = first && me.aim ? judgeAim(world, me.aim, ahead && merit(world, ahead.id) - merit(world, p.id) > BACKUP_GAP ? ahead.name : undefined) : null
  const target = first ? aim?.goal ?? chooseGoal(world) : null
  // 고른 포지션이 이미 지망 그대로이고 감독이 받아들이면, 새 자리를 덧붙이지 않고 고른 자리만 연습한다
  if (first) setGoal(world, aim?.goal ?? specialty(world), !!aim && aim.goal === me.aim && aimAsChosen(world, aim.goal))
  const keep = !!due && old?.plan === verdict.plan // 같은 계획의 효과는 다시 걸지 않는다
  const stretch = !first && (reason === 'season' || reason === 'promoted') && canStretch(world, levelPerfBonus(world, p.id))
  let next: Goal | null = null
  if (target) {
    if (widenGoal(target, world.status[p.id].practice) !== me.goal) { next = target; verdict.plan = 'convert' }
    else if (verdict.plan === 'convert') verdict.plan = p.age <= YOUNG ? 'develop' : 'play'
  } else if (stretch) { next = 'starter'; verdict.plan = 'convert' }
  else if (verdict.plan === 'convert' && !keep) {
    next = nextGoal(world, me.goal!)
    // 더 넓힐 자리가 없다(불펜 등). 재정비는 성적·부상·웨이버 같은 근거가 있을 때만 주므로, 능력치만으로는 나이에 따라 육성이나 실전으로 둔다
    if (!next) verdict.plan = p.age <= YOUNG ? 'develop' : 'play'
  }
  me.role.plan = verdict.plan
  const gap = first ? toolGap(world) : null
  const why = gap && next === gap.goal ? check('✕', gap.why) : ''

  const score = (x: typeof p) => `${x.name}(종합 ${Math.round(overall(x))})`, mine = `나(종합 ${Math.round(overall(p))})`
  const rival = isP ? undefined : mates(world)[0]
  // 불펜으로 뛸 투수의 경쟁자는 선발진에 들지 않는 투수다(평가가 높은 다섯)
  const pen = isP && (next ?? me.goal) === 'reliever', staff = pen ? '불펜 투수진' : '선발 투수진'
  const rivals = rivalsOf(world, next ?? me.goal)
  const spot = POSITION_KO[p.position as keyof typeof POSITION_KO]
  const versus = isP ? `${staff}: ${rivals.map(score).join(', ')}\n${mine}`
    : rival ? `${spot} 경쟁자 ${score(rival)}, ${mine}` : `${spot} 자리에는 경쟁자가 없습니다`
  const order = weakestRatings(p), weak = order[0], strong = order.at(-1)!
  const chat = queueChat(world, 'meet.team', `${versus}\n강점은 ${RATING_KO[strong]}, 약점은 ${RATING_KO[weak]}`, {
    ...verdict, weak, goal: next ?? me.goal!, ...(keep && { keep: 1 }), ...(next && { change: `육성 목표: ${GOAL_NAME[me.goal!]} → ${GOAL_NAME[next]}` }),
    checks: withChecks(checks, why),
    // 입단일은 확인만. 올라가는 제안(선발 전환)은 거절해도 벌점이 없다
    ...(reason === 'debut' && { confirm: 1 }), ...(stretch && { up: 1 }),
    // 화면의 좌우 상자
    head: isP ? staff : `${spot} 경쟁자`, rivals: rivals.map(x => `${x.name} · 종합 ${Math.round(overall(x))}`).join('\n'),
    me: `${p.name} · 종합 ${Math.round(overall(p))}`,
  })
  chat.line = due?.line ?? hello
  const job = isP || world.phase !== 'season' || world.status[me.playerId].injury ? null : tellOrder(world, chat)
  // 프로에서 온 선수에게는 '지망'·'키운다'고 하지 않는다
  const pro = isPro(me.entry)
  if (aim) chat.line += aim.why ? ` ${pro ? '원하는 자리는 알고 있습니다' : '지망은 잘 들었습니다'}. ${aim.why}. 당분간 ${GOAL_NAME[aim.goal]}로 ${pro ? '기용하겠습니다' : '키우겠습니다'}.`
    : ` ${pro ? '원하는 대로' : '지망대로'} ${GOAL_NAME[aim.goal]}로 ${pro ? '기용하겠습니다' : '키워 보겠습니다'}.`
  if (job) chat.line += ` ${job}`
  return [chat]
}

/** 타자에게는 면담에서 보직을 정해 알린다. 보직 칩을 면담에 싣고, 덧붙일 말을 돌려준다 */
function tellOrder(world: World, chat: Chat): string {
  const { me } = world, slot = settleMyOrder(world), role = slot ? orderRole(slot) : '벤치 요원'
  me.batTold = { club: clubKey(me.teamId, me.level), slot }
  chat.ctx.job = role
  return slot ? `타순은 ${role}${slot >= 6 ? '을' : '를'} 맡기겠습니다.` : '당분간은 벤치에서 출발합니다. 자리가 나면 타순을 알려 주겠습니다.'
}

/** 스카우트 책임자의 첫인상. 플레이스타일 1축을 말한다 */
const SCOUT_BAT: Partial<Record<Player['batStyles']['s1'], string>> = {
  power: '담장을 넘기는 그 스윙에 눈이 갔습니다.', contact: '어떤 공이든 맞혀 내는 게 인상적이었습니다.',
  eye: '나쁜 공에 손이 안 나가는 걸 오래 봤습니다.', gap: '외야 사이를 가르는 타구가 좋았습니다.',
  slugEye: '골라 낼 줄도, 크게 칠 줄도 알더군요.', allround: '어디 하나 빠지는 데가 없어 보였습니다.',
}
const SCOUT_PIT: Record<NonNullable<Player['pitchStyles']>['s1'], string> = {
  power: '타자를 힘으로 누르는 모습에 눈이 갔습니다.', command: '원하는 곳에 꽂아 넣는 게 인상적이었습니다.',
  funky: '타자들이 타이밍을 못 잡더군요.', groundball: '낮게 던져 땅볼을 끌어내는 게 좋았습니다.',
  flyball: '높은 공으로 타자를 띄워 잡는 게 좋았습니다.', eater: '긴 이닝을 끄떡없이 버티는 걸 봤습니다.',
  doctorK: '방망이를 헛돌리는 공이 눈에 띄었습니다.', balanced: '어떤 상황에서도 자기 공을 던지더군요.',
}

/** 첫인상에 가장 강한 능력을 덧붙인다. 스타일이 이미 말한 능력이면 '도' 대신 그 능력을 짚는다 */
export function scoutLine(p: Player): string {
  const style = p.pitchStyles ? PITCHER_STYLES.s1[p.pitchStyles.s1] : BATTER_STYLES.s1[p.batStyles.s1]
  const first = p.pitchStyles ? SCOUT_PIT[p.pitchStyles.s1] : SCOUT_BAT[p.batStyles.s1]
  const top = weakestRatings(p).at(-1)!, name = RATING_KO[top]
  const again = (style.ratings?.[top] ?? 0) > 0
  return `${first ? `${first} ` : ''}${again ? `그 ${name}, 진짜더군요.` : `${name}도 좋더군요.`}`
}

/** 구단 수뇌부의 한마디: 영입 배경과 당부 */
function welcome(world: World): string {
  const { me } = world, p = world.players[me.playerId], rng = createRng(hashSeed(world.seed, 'staff', me.teamId))
  const name = () => `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`
  const team = teamDisplayName(me.teamId, 'MLB')
  const bonus = `${Math.round(me.entry.bonusK / 10)}만 달러`
  const why = me.entry.kind === 'draft' ? `${me.entry.round}라운드 전체 ${me.entry.pick}순위, 오래 지켜본 끝에 뽑았습니다.`
    : me.entry.kind === 'intl' ? `계약금 ${bonus}를 걸 만한 선수라고 판단했습니다. 먼 길 와 줘서 고맙습니다.`
    : me.entry.kind === 'posting' ? '자국 리그에서 보여 준 모습을 오래 지켜봤습니다. 여기서도 기대합니다.'
    : me.entry.kind === 'overseas' ? `${leagueShort(me.entry)}에서 보여 준 모습을 오래 지켜봤습니다. 여기서도 기대합니다.`
    : '지금 우리에게 필요한 선수라고 보고 기회를 드리기로 했습니다.'
  return [
    `단장 ${npcOf(world, 'front').name}: "${team}에 온 걸 환영합니다. ${why} 잘 부탁합니다."`,
    `스카우트 책임자 ${name()}: "${scoutLine(p)} 앞으로 잘 부탁해요."`,
    `육성 총괄 ${name()}: "급하게 올리지 않겠습니다. 여기서부터 같이 차근차근 갑시다."`,
    `감독 ${npcOf(world, 'manager').name}: "자세한 얘기는 면담에서 합시다. 잘 부탁해요."`,
  ].join('\n')
}

/** 입단 기자회견 */
function queueCeremony(world: World): Chat[] {
  const ask = (topic: 'debut.hello' | 'debut.strength' | 'debut.goal', facts: string, line: string, ctx: Chat['ctx'] = {}) => {
    const chat = queueChat(world, topic, facts, ctx)
    chat.line = line
    return chat
  }
  return [
    ask('debut.hello', '입단 기자회견 (1/3)', world.me.entry.kind === 'posting' ? '미국 무대에 첫발을 내디뎠습니다. 소감이 어떻습니까?'
      : world.me.entry.kind === 'overseas' ? `${leagueShort(world.me.entry)}를 거쳐 메이저리그 구단에 왔습니다. 소감이 어떻습니까?` : '프로에 첫발을 내디뎠습니다. 소감이 어떻습니까?'),
    ask('debut.strength', '입단 기자회견 (2/3)', '본인의 가장 큰 강점은 뭐라고 생각합니까?'),
    ask('debut.goal', '입단 기자회견 (3/3)', '올해 목표를 말씀해 주시겠습니까?'),
  ]
}

type Welcome = { notice?: string; chats: Chat[] }

/**
 * 아침 일정 앞에 끼울 것. 새 게임의 첫날은 입단식과 면담, 구단이 바뀌거나 처지가 달라진 뒤 첫 아침은 면담. 없으면 null.
 * 바뀐 것이 없으면 월드를 건드리지 않는다(화면을 열기만 해도 결과가 달라지면 안 된다).
 */
export function welcomeOf(world: World): Welcome | null {
  const { me } = world
  if (me.debut) {
    delete me.debut; me.metTeam = me.teamId; me.numberAsk = 'debut'
    const notice = welcome(world)
    return { notice, chats: [...queueCeremony(world), ...queueMeeting(world, 'debut', '반갑습니다.')] }
  }
  if (me.metTeam === undefined || world.spot?.some(s => s.up === me.playerId)) return null // 하루짜리 임시 콜업은 승격·강등 면담을 하지 않는다
  // 만난 적 없는 새 감독: 값이 없으면 새 게임 때의 첫 감독을 만난 것으로 본다(옛 저장은 면담이 뜨지 않는다)
  const now = world.managers?.[me.teamId]?.n ?? 1, known = me.metManager?.team === me.teamId ? me.metManager.n : me.metManager ? now : 1
  const fresh = me.level === 'MLB' && me.metTeam === me.teamId && now > known && !world.status[me.playerId].injury
  const moved = me.metTeam !== me.teamId
  const reason: Reason | null = moved ? (me.setback === 'waiver' ? 'waiver' : 'moved') : reviewReason(world) ?? (fresh ? 'manager' : null)
  if (!reason) return null
  me.metTeam = me.teamId; me.metManager = { team: me.teamId, n: now }
  // 레벨을 옮겨 처음 만나는 감독은 이름을 밝힌다
  const boss = npcOf(world, 'manager'), intro = fresh ? `새로 부임한 ${boss.name}입니다.` : (reason === 'promoted' || reason === 'demoted') && !boss.memory.length ? `${boss.name}입니다.` : ''
  const hello = reason === 'manager' ? `${intro} 앞으로 잘 부탁합니다. 잠깐 얘기 좀 합시다.`
    : reason === 'moved' || reason === 'waiver' ? greeting(world)
    : `${intro} 잠깐 얘기 좀 합시다.`.trim()
  return { chats: queueMeeting(world, reason, hello) }
}

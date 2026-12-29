import { LEVELS, teamDisplayName } from '../data/teams'
import { NAMES } from '../data/names'
import { npcOf } from '../npc/state'
import { createRng, hashSeed, pick } from '../sim/rng'
import { queueChat, type Chat } from './chat'
import { lines, RATING_KO } from './decisions'
import { absDay } from './form'
import { LEVEL_MEAN } from './generate'
import { canStretch, chooseGoal, GOAL_NAME, judgeAim, nextGoal, specialty, toolGap, widenGoal, type Goal } from './goal'
import { setGoal } from './positions'
import { rotationOf } from './lineup'
import { overall } from './overall'
import { levelPerfBonus, merit, evalBonus, futureBonus, perfBonus, statAt } from './perf'
import { activeRole, type Plan, type Role, type RoleState, type Why } from './role'
import { BACKUP_GAP, MID_REVIEW, POSITION_KO } from './rules'
import { weakestRatings } from './training'
import { clubKey, isPro, leagueShort, type World } from './world'
import { managerName } from './staff'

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

/** 면담에서 견주는 경쟁자: 야수는 같은 포지션 1위, 선발로 키우는 투수는 선발진, 불펜으로 키우는 투수는 선발진 밖의 상위 다섯 */
function rivalsOf(world: World, goal = world.me.goal) {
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

/** 첫 입단은 보여 준 것이 없으니 입단 방식·나이·능력치로만 본다. 전력 핵심은 없다 */
function judgeDebut(world: World): Verdict {
  const { entry, playerId, level } = world.me, p = world.players[playerId], good = overall(p) >= LEVEL_MEAN[level] || beatsRivals(world)   // 그 뒤 면담과 같은 기준
  if (entry.kind === 'draft') {
    const top = entry.round <= TOP_ROUND
    if (p.age <= 20) return top ? v('prospect', 'develop') : good ? v('prospect', 'play') : v('specialist', 'develop')
    return good ? v('ready', 'play') : top ? v('prospect', 'develop') : v('specialist', 'convert')
  }
  if (entry.kind === 'intl') {
    if (p.age <= 18) return entry.bonusK >= BIG_BONUS_K ? v('prospect', 'develop') : good ? v('prospect', 'play') : v('specialist', 'develop')
    if (good) return v('ready', 'play')
    return p.age <= 22 ? v('prospect', 'develop') : v('specialist', 'convert')
  }
  if (isPro(entry)) return good ? v('ready', 'play') : v('specialist', 'play') // 프로에서 온 선수는 자리를 바꾸게 하지 않는다
  return good ? v('ready', 'play') : p.age < 30 ? v('specialist', 'convert') : v('specialist', 'play')
}

/** 겪은 일이 먼저, 그다음 노쇠·자리, 마지막이 나이와 실력(성적 포함) */
export function judge(world: World, reason: Reason): Verdict {
  if (reason === 'debut') return judgeDebut(world)
  const { me } = world, p = world.players[me.playerId], st = world.status[me.playerId], prev = me.role?.role
  const score = reason === 'review' || reason === 'slump' ? evalBonus(world) : futureBonus(world, p.id), strength = overall(p) - LEVEL_MEAN[me.level] + PERF_POINTS * score
  const rival = mates(world)[0], good = strength >= 0 || beatsRivals(world), young = p.age <= YOUNG
  const great = strength >= GREAT && (!rival || merit(world, p.id) >= merit(world, rival.id))
  const blocked = p.position !== 'P' && !!rival && merit(world, rival.id) - merit(world, p.id) > BACKUP_GAP

  if (reason === 'injury') { const was = prev ?? (good ? 'ready' : young ? 'prospect' : 'specialist'); return v(p.age >= OLD ? (was === 'core' ? 'ready' : 'specialist') : was, 'rebuild') }   // 노장은 한 단계 내린다
  if (reason === 'waiver') return v(st.outrighted && me.role?.teamId === me.teamId ? 'specialist' : good ? 'ready' : young ? 'prospect' : 'specialist', 'rebuild')
  // 성적 때문에 내려왔을 때만 재정비다. 그 밖의 강등(확장 엔트리 종료·자리 정리)은 새 레벨에서 평소대로 본다
  if (reason === 'demoted' && poorStint(world)) return v(prev === 'core' ? 'ready' : prev === 'ready' ? (young ? 'prospect' : 'specialist') : prev ?? 'specialist', 'rebuild')
  if (reason === 'slump') {
    if (prev === 'specialist') return v('specialist', 'convert')
    return v(prev === 'core' ? 'ready' : prev === 'prospect' || young ? 'prospect' : 'specialist', 'rebuild')
  }
  if (st.rule5) return v('specialist', 'play')
  if (p.age >= VETERAN) return great ? v('core', 'play') : good ? v('ready', 'play') : v('specialist', 'convert')   // 못 미치면 불펜·유틸리티로 수명을 늘린다
  if (great) return v('core', 'play')
  if (reason === 'promoted' && me.level === 'MLB' && st.mlbDays < 10 && !good) return v(young ? 'prospect' : 'specialist', 'play')
  if (reason === 'promoted' && me.level !== 'MLB' && score >= DOMINANT) return v('ready', 'play')
  if (good) return blocked ? v('ready', 'convert') : v('ready', 'play')
  return young ? v('prospect', 'develop') : p.age < 30 ? v('specialist', 'convert') : v('specialist', 'play')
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

const RANK: Record<Role, number> = { specialist: 0, prospect: 1, ready: 2, core: 3 }
/** 올 시즌 성적을 평가할 만큼 뛰었는지 */
function sampled(world: World): boolean {
  const s = statAt(world, world.me.playerId, world.me.level)
  return !!s && (world.players[world.me.playerId].position === 'P' ? s.pitch.outs >= MID_REVIEW.minOuts : s.bat.pa >= MID_REVIEW.minPA)
}

/** 시즌 중 평가. 진로를 바꾸는 얘기는 비시즌·이적 면담에서만 꺼낸다 */
function judgeMid(world: World, why: Why, prev: RoleState): Verdict {
  const cold = trendOf(world) < 0
  let { role, plan } = judge(world, why === 'cold' ? 'slump' : 'review')
  // 시즌 중에는 성적이 받쳐 줄 때만 올리고 내린다(능력치만으로는 바꾸지 않는다)
  const score = sampled(world) ? evalBonus(world) : 0, up = score >= MID_REVIEW.proof
  if (RANK[role] > RANK[prev.role] ? !up : RANK[role] < RANK[prev.role] && score > -MID_REVIEW.proof) role = prev.role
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
  const why: Why | null = half ? 'half'
    : trend !== role.trend && today - me.drift.trendDay >= MID_REVIEW.formDays ? (trend > 0 ? 'hot' : trend < 0 ? 'cold' : 'calm')
    : standing !== role.standing && today - me.drift.standingDay >= MID_REVIEW.standingDays ? (standing ? 'crowded' : 'open')
    : null
  if (!why || today - role.day < MID_REVIEW.holdDays || (role.mid ?? 0) >= MID_REVIEW.max) return
  // 자리 사정은 표본 없이도 알 수 있지만, 성적으로 하는 평가는 뛴 만큼 쌓여야 한다
  if (why !== 'open' && why !== 'crowded' && !sampled(world)) return
  role.trend = trend; role.standing = standing
  const next = judgeMid(world, why, role)
  if (next.role === role.role && next.plan === role.plan) return
  me.due = { ...next, why, line: lines.review(why) }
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
  const verdict: Verdict = due ? { role: due.role, plan: due.plan } : judge(world, reason)
  const mid = (old?.year === world.year ? old.mid ?? 0 : 0) + Number(!!due)
  me.role = { ...verdict, teamId: me.teamId, level: me.level, year: world.year, day: absDay(world), trend: trendOf(world), standing: standingOf(world), ...(mid && { mid }) }
  delete me.setback; delete me.review; delete me.due

  // 육성 목표는 지금 자리의 전문에서 시작하고, 넓히거나 바꾸는 것은 진로 재설계로 알린다
  // 새 게임의 지망이 있으면 감독이 받아들이거나 다른 길을 정해 바로 목표로 삼는다
  const first = !me.goal, ahead = mates(world)[0]
  const aim = first && me.aim ? judgeAim(world, me.aim, ahead && merit(world, ahead.id) - merit(world, p.id) > BACKUP_GAP ? ahead.name : undefined) : null
  const target = first ? aim?.goal ?? chooseGoal(world) : null
  if (first) setGoal(world, aim?.goal ?? specialty(world))
  const keep = !!due && old?.plan === verdict.plan // 같은 계획의 효과는 다시 걸지 않는다
  const stretch = !first && (reason === 'season' || reason === 'promoted') && canStretch(world, levelPerfBonus(world, p.id))
  let next: Goal | null = null
  if (target) {
    if (widenGoal(target, world.status[p.id].practice) !== me.goal) { next = target; verdict.plan = 'convert' }
    else if (verdict.plan === 'convert') verdict.plan = p.age <= YOUNG ? 'develop' : 'play'
  } else if (stretch) { next = 'starter'; verdict.plan = 'convert' }
  else if (verdict.plan === 'convert' && !keep) {
    next = nextGoal(me.goal!)
    // 더 넓힐 자리가 없다(불펜 등). 재정비는 성적·부상·웨이버 같은 근거가 있을 때만 주므로, 능력치만으로는 나이에 따라 육성이나 실전으로 둔다
    if (!next) verdict.plan = p.age <= YOUNG ? 'develop' : 'play'
  }
  me.role.plan = verdict.plan
  const gap = first ? toolGap(world) : null
  const why = gap && next === gap.goal ? ` (${gap.why})` : ''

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
    ...verdict, weak, goal: next ?? me.goal!, ...(keep && { keep: 1 }), ...(next && { change: `육성 목표: ${GOAL_NAME[me.goal!]} → ${GOAL_NAME[next]}${why}` }),
    // 입단일은 확인만. 올라가는 제안(선발 전환)은 거절해도 벌점이 없다
    ...(reason === 'debut' && { confirm: 1 }), ...(stretch && { up: 1 }),
    // 화면의 좌우 상자
    head: isP ? staff : `${spot} 경쟁자`, rivals: rivals.map(x => `${x.name} · 종합 ${Math.round(overall(x))}`).join('\n'),
    me: `${p.name} · 종합 ${Math.round(overall(p))}`,
  })
  chat.line = due?.line ?? hello
  // 프로에서 온 선수에게는 '지망'·'키운다'고 하지 않는다
  const pro = isPro(me.entry)
  if (aim) chat.line += aim.why ? ` ${pro ? '원하는 자리는 알고 있습니다' : '지망은 잘 들었습니다'}. ${aim.why}. 당분간 ${GOAL_NAME[aim.goal]}로 ${pro ? '기용하겠습니다' : '키우겠습니다'}.`
    : ` ${pro ? '원하는 대로' : '지망대로'} ${GOAL_NAME[aim.goal]}로 ${pro ? '기용하겠습니다' : '키워 보겠습니다'}.`
  return [chat]
}

/** 구단 수뇌부의 한마디: 영입 배경과 당부 */
function welcome(world: World): string {
  const { me } = world, p = world.players[me.playerId], rng = createRng(hashSeed(world.seed, 'staff', me.teamId))
  const name = () => `${pick(rng, NAMES.USA.first)} ${pick(rng, NAMES.USA.last)}`
  const team = teamDisplayName(me.teamId, 'MLB'), strong = RATING_KO[weakestRatings(p).at(-1)!]
  const bonus = `${Math.round(me.entry.bonusK / 10)}만 달러`
  const why = me.entry.kind === 'draft' ? `${me.entry.round}라운드 전체 ${me.entry.pick}순위, 오래 지켜본 끝에 뽑았습니다.`
    : me.entry.kind === 'intl' ? `계약금 ${bonus}를 걸 만한 선수라고 판단했습니다. 먼 길 와 줘서 고맙습니다.`
    : me.entry.kind === 'posting' ? '자국 리그에서 보여 준 모습을 오래 지켜봤습니다. 여기서도 기대합니다.'
    : me.entry.kind === 'overseas' ? `${leagueShort(me.entry)}에서 보여 준 모습을 오래 지켜봤습니다. 여기서도 기대합니다.`
    : '지금 우리에게 필요한 선수라고 보고 기회를 드리기로 했습니다.'
  return [
    `단장 ${npcOf(world, 'front').name}: "${team}에 온 걸 환영합니다. ${why} 잘 부탁합니다."`,
    `스카우트 책임자 ${name()}: "${strong} 쪽을 보고 강하게 추천했습니다. 앞으로 잘 부탁해요."`,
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
  if (me.metTeam === undefined) return null
  // 만난 적 없는 새 감독: 값이 없으면 새 게임 때의 첫 감독을 만난 것으로 본다(옛 저장은 면담이 뜨지 않는다)
  const now = world.managers?.[me.teamId]?.n ?? 1, known = me.metManager?.team === me.teamId ? me.metManager.n : me.metManager ? now : 1
  const fresh = me.metTeam === me.teamId && now > known && !world.status[me.playerId].injury
  const moved = me.metTeam !== me.teamId
  const reason: Reason | null = moved ? (me.setback === 'waiver' ? 'waiver' : 'moved') : reviewReason(world) ?? (fresh ? 'manager' : null)
  if (!reason) return null
  me.metTeam = me.teamId; me.metManager = { team: me.teamId, n: now }
  const intro = fresh ? `새로 부임한 ${managerName(world, me.teamId)}입니다.` : ''
  const hello = reason === 'manager' ? `${intro} 앞으로 잘 부탁합니다. 잠깐 얘기 좀 합시다.`
    : reason === 'moved' || reason === 'waiver' ? greeting(world)
    : `${intro} 잠깐 얘기 좀 합시다.`.trim()
  return { chats: queueMeeting(world, reason, hello) }
}

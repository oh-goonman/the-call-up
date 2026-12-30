import { WEAR, wearOf } from './wear'
import { clamp } from '../util'
import { fatigueShift } from './coach-effect'
import { coachTone } from './coach-voice'
import { analyticsWeight } from './analytics'
import { npcOf, ROLE_KO } from '../npc/state'
import { STAFF, stakeOf, type Duty, type Staff } from './authority'
import { expectedQuality, expectedTrend, luckGap } from './slump'
import { benchStreak, startedRecently } from './form'
import { mgrLevel as levelPerfBonus, mgrMerit as merit } from './perf'
import { penFit, PEN_RANK } from './pen'
import { stintLog } from './form'
import { streakOf } from './streak'
import { myBatRole } from './batting-order'
import { batTarget } from './bat-role'
import { managerOf } from './staff'
import { optionLimitReached, optionsLeft } from './roster'
import { clubKey, isPitcher, type PenRole, type World } from './world'

/** 의견 한 줄: 누가, ○인지 △인지, 요청에 찬성(+)·반대(−)하는 정도(−1~1), 말, 확률에 얹히는 값 */
export type Opinion = { role: Staff; stake: '○' | '△'; stance: number; text: string; shift: number }
export type Direction = 'more' | 'less'
/** 분석팀 의견의 최대치는 구단의 분석 활용 비중에 비례한다(신뢰가 아니라 구단 성향·시장이 정한다) */
const ANALYST_W = 0.16
export const OPINION_W = 0.08 // 인물 한 명의 의견이 수락 확률에 얹는 최대치


/** 코치: 몸 상태(피로)로 본다. 더 뛰겠다는 요청에는 피로가 걸리고, 덜 뛰겠다는 요청에는 피로가 이유가 된다 */
function coachView(world: World, dir: Direction): { stance: number; text: string } {
  const f = world.status[world.me.playerId].fatigue
  const more = dir === 'more' ? 1 : -1
  const tone = coachTone(world), s = fatigueShift(world)   // 강훈련 코치는 피로를 더 참고 유연한 코치는 일찍 걱정한다
  if (f >= 70 + s) return { stance: -more, text: `${tone}피로가 많이 쌓여서 무리하는 건 걱정됩니다` }
  if (f >= 55 + s) return { stance: -0.5 * more, text: `${tone}몸이 조금 무거운 편입니다` }
  if (dir === 'more' && f <= 30 + s) return { stance: 0.5, text: '몸 상태가 좋아서 더 뛰어도 됩니다' }
  if (dir === 'less' && f <= 15 + s) return { stance: -0.5, text: '몸이 가벼운데 굳이 쉴 필요가 있나 싶습니다' } // 쉬겠다는 요청에 대한 반대는 정말 쌩쌩할 때만
  return { stance: 0, text: '몸 상태는 무난합니다' }
}

/** 메디컬(○): 몸이 위험할 때만 의견을 낸다(피로가 많이 쌓였거나 최근 부상이 거듭된 때). 평소에는 관여하지 않아 기존 요청의 수락 확률을 흔들지 않는다 */
function medicalView(world: World, dir: Direction): { stance: number; text: string } | null {
  const st = world.status[world.me.playerId], more = dir === 'more' ? 1 : -1
  if (st.fatigue >= 70) return { stance: -more, text: '회복 지표가 좋지 않아 무리하면 부상 위험이 큽니다' }
  if (wearOf(st) >= WEAR.talk) return { stance: -0.5 * more, text: '시즌 내내 쌓인 부담이 커서 부하를 줄이는 편이 안전합니다' }
  if ((st.hist?.length ?? 0) >= 3) return { stance: -0.5 * more, text: '최근 부상이 잦아 부하를 조절하는 편이 안전합니다' }
  return null
}

/** 분석팀: 맞은 타구로 계산한 기대 결과와 실제 결과의 차이로 본다. 결과가 나빴어도 내용이 좋으면 기회를 줄 만하고, 결과만 좋았다면 거품이다 */
function analystView(world: World, dir: Direction): { stance: number; text: string } {
  const gap = luckGap(world)
  if (!gap) return { stance: 0, text: '아직 자료가 부족해 판단하기 어렵습니다' }
  const s = clamp(gap.g / 0.06, -1, 1) * gap.rel * (dir === 'more' ? 1 : -1)
  if (gap.g > 0.02) return { stance: s, text: '타구 질에 비해 결과가 나빴습니다. 기대 성적은 좋습니다' }
  if (gap.g < -0.02) return { stance: s, text: '결과가 타구 질보다 좋았습니다. 운이 따른 면이 큽니다' }
  return { stance: 0, text: '기대 성적과 실제 성적이 비슷합니다' }
}

/** 프런트(△): 부진이 길고 마이너 옵션이 남아 있으면 더 뛰겠다는 요청에 제동을 건다 */
function frontView(world: World, dir: Direction): { stance: number; text: string } | null {
  const me = world.me.playerId, st = world.status[me]
  if (dir !== 'more' || world.me.level !== 'MLB' || streakOf(st) > -3 || optionsLeft(st) <= 0 || optionLimitReached(world, me)) return null
  return { stance: -1, text: '부진이 길어져 마이너에서 정비하는 안을 검토 중입니다' }
}

type View = { stance: number; text: string }
/** 감독에게 하는 기용 요청의 종류: 선발 기회, 타순, 불펜 보직, 몸 상태로 보는 요청(로테이션·휴식) */
export type AskKind = 'start' | 'slot' | 'role' | 'body'

const mates = (world: World) => (world.clubs[clubKey(world.me.teamId, world.me.level)] ?? []).filter(id => id !== world.me.playerId && !world.status[id].injury && world.status[id].il === null)

/** 선발 기회(코치): 몸이 무거우면 몸 얘기가 먼저고, 아니면 같은 자리 경쟁자와 견준 기량을 말한다 */
function coachStart(world: World): View {
  const body = coachView(world, 'more')
  if (body.stance < 0) return body
  const pos = world.players[world.me.playerId].position, mine = merit(world, world.me.playerId)
  const best = Math.max(-Infinity, ...mates(world).filter(id => world.players[id].position === pos).map(id => merit(world, id)))
  if (best === -Infinity || best <= mine) return { stance: 0.7, text: '기량으로는 같은 자리 경쟁자보다 낫습니다. 기회를 줄 만합니다' }
  if (best - mine <= 3) return { stance: 0.2, text: '같은 자리 경쟁자와 기량 차이가 크지 않습니다' }
  return { stance: -0.5, text: '아직 같은 자리 경쟁자와 기량 차이가 있습니다' }
}
/** 선발 기회(분석팀): 맞은 타구로 본 기대 성적의 수준 */
function analystStart(world: World): View {
  const v = analystQuality(world)
  return v.stance > 0 ? { stance: v.stance, text: '맞은 타구로 본 기대 성적이 좋아 기회를 줄 만합니다' } : v.stance < 0 ? { stance: v.stance, text: '맞은 타구로 본 기대 성적이 아직 아쉽습니다' } : v
}

/** 최근 선발로 선 타순(가장 많이 선 칸). 없으면 null */
function usualSlot(world: World): number | null {
  const starts = stintLog(world).filter(e => e.started && e.slot).slice(-10)
  if (!starts.length) return null
  const count = new Map<number, number>()
  for (const e of starts) count.set(e.slot!, (count.get(e.slot!) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0][0]
}
/** 타순(분석팀): 가려는 자리의 역할(앞 타순은 출루, 중심 타선은 장타)과 내 타격 성향을 같은 팀 타자들과 견준다 */
function analystSlot(world: World, dir: Direction): View {
  const cur = usualSlot(world)
  if (cur === null) return { stance: 0, text: '아직 선발로 선 기록이 적어 판단하기 어렵습니다' }
  if (dir === 'less') return { stance: 0, text: '타순을 내리는 건 성향보다 부담의 문제라 따로 의견은 없습니다' }
  const to = batTarget(myBatRole(world), 'up', managerOf(world, world.me.teamId).style.order)
  const target = to === null ? null : to >= 3 ? 'middle' : 'top'
  if (!target) return { stance: -0.3, text: '이미 앞 타순이라 더 올라갈 자리가 마땅치 않습니다' }
  const bats = mates(world).filter(id => !isPitcher(world, id)).map(id => world.players[id].bat), me = world.players[world.me.playerId].bat
  const onBase = (b: typeof me) => (b.eye + b.contact) / 2, avg = (f: (b: typeof me) => number) => bats.reduce((a, b) => a + f(b), 0) / Math.max(1, bats.length)
  const gap = target === 'top' ? onBase(me) - avg(onBase) : me.power - avg(b => b.power)
  const what = target === 'top' ? '출루 능력' : '장타력', where = target === 'top' ? '앞 타순' : '중심 타선'
  return gap >= 5 ? { stance: 0.7, text: `${what}이 팀에서 좋은 편이라 ${where}에 맞습니다` } : gap >= -2 ? { stance: 0, text: `${what}은 팀 평균 수준이라 ${where}에 꼭 맞는다고 하긴 어렵습니다` }
    : { stance: -0.6, text: `${where}에 서기에는 ${what}이 아쉽습니다` }
}
/** 타순(코치): 요즘 타격감 */
function coachSlot(world: World, dir: Direction): View {
  const form = streakOf(world.status[world.me.playerId]), more = dir === 'more' ? 1 : -1
  if (form >= 2) return { stance: 0.5 * more, text: '요즘 타격감이 좋습니다' }
  if (form <= -2) return { stance: -0.5 * more, text: '타격감이 떨어져 있어 부담을 덜어 주는 편이 낫습니다' }
  return coachView(world, dir)
}

/** 보직마다 코치가 보는 능력: 뒷문은 구위·구속, 길게 던지는 보직은 체력, 원포인트는 구위 */
const ROLE_NEEDS: Partial<Record<PenRole, { keys: ('stuff' | 'velocity' | 'stamina' | 'control')[]; good: string; bad: string }>> = {
  closer: { keys: ['stuff', 'velocity'], good: '구위와 구속이 좋아 뒷문을 맡길 만합니다', bad: '뒷문을 맡기에는 구위가 아직 부족합니다' },
  setup: { keys: ['stuff', 'velocity'], good: '구위가 좋아 필승조로 쓸 만합니다', bad: '필승조로 쓰기에는 구위가 아직 부족합니다' },
  oneout: { keys: ['stuff'], good: '구위로 강타자 한 명을 잡을 힘이 있습니다', bad: '강타자를 상대하기에는 구위가 아쉽습니다' },
  long: { keys: ['stamina', 'control'], good: '체력과 제구가 좋아 길게 던질 수 있습니다', bad: '길게 던지기에는 체력이 부족합니다' },
  swing: { keys: ['stamina', 'control'], good: '체력이 좋아 선발과 불펜을 오갈 수 있습니다', bad: '선발과 불펜을 오가기에는 체력이 부족합니다' },
}
/** 불펜 보직(코치): 몸이 무거우면 몸 얘기가 먼저, 아니면 그 보직에 필요한 능력을 같은 팀 투수들과 견준다 */
function coachRole(world: World, role: PenRole, dir: Direction): View {
  const body = coachView(world, dir)
  if (body.stance < 0 && dir === 'more') return body
  const need = ROLE_NEEDS[role]
  if (!need) return { stance: 0, text: '그 보직은 몸 상태만 괜찮으면 맡을 수 있습니다' }
  const arms = mates(world).filter(id => isPitcher(world, id)).map(id => world.players[id].pitch!), me = world.players[world.me.playerId].pitch!
  const score = (p: typeof me) => need.keys.reduce((a, k) => a + p[k], 0) / need.keys.length
  const gap = score(me) - arms.reduce((a, p) => a + score(p), 0) / Math.max(1, arms.length)
  return gap >= 3 ? { stance: 0.6, text: need.good } : gap <= -3 ? { stance: -0.6, text: need.bad } : { stance: 0, text: '그 보직에 필요한 능력은 팀 평균 수준입니다' }
}
/** 불펜 보직(분석팀): 그 보직에 불펜에서 몇 번째로 어울리는지(주간 배정과 같은 점수: 능력 적합도 + 보직 중요도를 반영한 성적) */
function analystRole(world: World, role: PenRole): View {
  const { rank, size } = penFit(world, role)
  if (!size) return { stance: 0, text: '불펜 자료가 부족해 판단하기 어렵습니다' }
  const seats = role === 'closer' || role === 'oneout' ? 1 : role === 'setup' ? 2 : 3
  if (rank === 0) return { stance: 1, text: '그 보직 적합도가 불펜에서 가장 높습니다' }
  if (rank < seats) return { stance: 0.5, text: '그 보직을 맡을 만한 적합도입니다' }
  if (rank < seats + 2) return { stance: -0.3, text: '그 보직에 조금 더 어울리는 투수가 있습니다' }
  return { stance: -0.8, text: '그 보직에는 더 어울리는 투수가 여럿 있습니다' }
}
/** 불펜 보직(메디컬): 연투가 잦은 중요한 보직인데 몸에 쌓인 부담이 클 때만 반대한다 */
function medicalRole(world: World, role: PenRole, dir: Direction): View | null {
  const st = world.status[world.me.playerId]
  if (dir === 'more' && PEN_RANK[role] <= PEN_RANK.setup && (st.fatigue >= 60 || wearOf(st) >= WEAR.talk)) return { stance: -0.8, text: '연투가 잦은 보직이라 쌓인 부담이 걱정됩니다' }
  return medicalView(world, dir)
}
/** 지금 주전으로 뛰고 있는가(타자: 최근 5경기 4번 이상 선발, 투수: 선발 로테이션이거나 자주 등판) */
const regular = (world: World) => benchStreak(world) < 1 && startedRecently(world, 5) >= 4
/** 분석팀: 기대 성적의 수준. 좋은 성적이 예상되면 +(붙잡을 가치), 나쁘면 − */
function analystQuality(world: World): View {
  const x = expectedQuality(world)
  if (!x) return { stance: 0, text: '아직 자료가 부족해 판단하기 어렵습니다' }
  const s = clamp(x.q / 0.04, -1, 1) * x.rel
  return x.q > 0.015 ? { stance: s, text: '맞은 타구로 본 기대 성적이 좋습니다' } : x.q < -0.015 ? { stance: s, text: '맞은 타구로 본 기대 성적이 아쉽습니다' } : { stance: 0, text: '기대 성적은 평균 수준입니다' }
}

/** 집중 훈련(코치가 결정): 감독은 일정과 피로, 분석팀은 기대 성적의 흐름, 프런트는 육성 계획 */
function trainingView(world: World, role: Staff, kind: string): View | null {
  const f = world.status[world.me.playerId].fatigue
  if (role === 'manager') {
    if (f >= 65) return { stance: -0.5, text: '경기 일정에 지장이 가지 않을지 걱정됩니다' }
    if (benchStreak(world) >= 2) return { stance: 0.5, text: '경기에 못 나가는 동안 훈련으로 다듬는 건 좋습니다' }
    return { stance: 0, text: '일정상 문제는 없습니다' }
  }
  if (role === 'analyst') {
    if (kind === 'fielding' || kind === 'conditioning') return { stance: 0, text: '이 훈련은 제 자료로는 판단하기 어렵습니다' }
    const t = expectedTrend(world)
    if (t === null) return { stance: 0, text: '아직 자료가 부족해 판단하기 어렵습니다' }
    return t < -0.02 ? { stance: 1, text: '최근 기대 성적이 떨어져 손볼 필요가 있습니다' } : t > 0.02 ? { stance: -0.3, text: '최근 기대 성적이 올라오는 중이라 지금은 두고 봐도 됩니다' } : { stance: 0, text: '기대 성적은 큰 변화가 없습니다' }
  }
  if (role === 'medical') return f >= 65 ? { stance: -0.5, text: '피로가 높은 상태라 회복이 먼저입니다' } : null
  if (role === 'front') { // △: 육성 중인 선수일 때만
    const plan = world.me.role?.plan
    return plan === 'develop' || plan === 'rebuild' ? { stance: 1, text: '육성 계획에 맞는 훈련입니다' } : null
  }
  return null
}

/** 트레이드 요청(프런트가 결정): 구단이 나를 붙잡고 싶어 하는지 */
function tradeView(world: World, role: Staff): View | null {
  const age = world.players[world.me.playerId].age
  if (role === 'manager') return regular(world) && levelPerfBonus(world, world.me.playerId) >= 0 ? { stance: -1, text: '주전으로 필요한 선수입니다' } : benchStreak(world) >= 3 ? { stance: 0.5, text: '자리를 마련해 주기 어렵다면 보내는 것도 방법입니다' } : { stance: 0, text: '특별한 의견은 없습니다' }
  if (role === 'coach') return age <= 24 ? { stance: -0.5, text: '더 키우고 싶은 선수입니다' } : age >= 31 ? { stance: 0.3, text: '뛸 기회를 찾는 편이 나을 수도 있습니다' } : { stance: 0, text: '특별한 의견은 없습니다' }
  if (role === 'analyst') { const v = analystQuality(world); return { stance: -v.stance * 0.5, text: v.stance > 0 ? '기대 성적이 좋아 구단이 놓치기 싫어할 선수입니다' : v.stance < 0 ? '기대 성적으로는 이적도 방법입니다' : v.text } }
  return null
}

/** 연장 계약 문의(프런트가 결정): 구단이 묶어 둘 만한 선수인지 */
function renewView(world: World, role: Staff): View | null {
  const age = world.players[world.me.playerId].age
  if (role === 'manager') return regular(world) && levelPerfBonus(world, world.me.playerId) >= 1 ? { stance: 1, text: '꼭 붙잡아야 할 선수입니다' } : benchStreak(world) >= 3 ? { stance: -0.5, text: '지금 자리에서는 쓰임이 많지 않습니다' } : { stance: 0, text: '특별한 의견은 없습니다' }
  if (role === 'coach') return age <= 29 ? { stance: 0.5, text: '아직 성장할 여지가 있어 묶어 둘 만합니다' } : age >= 33 ? { stance: -0.5, text: '나이에 따른 하락이 걱정됩니다' } : { stance: 0, text: '특별한 의견은 없습니다' }
  if (role === 'analyst') return analystQuality(world)
  return null
}

/** 업무와 방향에 대한 ○·△ 의견들과 수락 확률에 더할 값. ●(결정자)의 판단은 기존 공식이 한다. arg는 집중 훈련 종류 같은 요청의 선택값 */
export function opinionsFor(world: World, duty: Duty, dir: Direction, arg?: string, kind: AskKind = 'body'): { opinions: Opinion[]; delta: number } {
  const out: Opinion[] = []
  const push = (role: Staff, stake: '○' | '△', v: View | null) => {
    if (!v) return
    out.push({ role, stake, stance: v.stance, text: v.text, shift: (role === 'analyst' ? ANALYST_W * analyticsWeight(world, world.me.teamId, world.players[world.me.playerId].position === 'P' ? 'pitching' : 'order') : OPINION_W * (stake === '○' && role !== 'medical' ? 0.5 + npcOf(world, role).trust / 100 : 1)) * v.stance })
  }
  for (const role of STAFF) {
    const stake = stakeOf(duty, role)
    if (stake !== '○' && stake !== '△') continue
    if (duty === 'training') push(role, stake, trainingView(world, role, arg ?? ''))
    else if (duty === 'trade') push(role, stake, tradeView(world, role))
    else if (duty === 'renew') push(role, stake, renewView(world, role))
    else if (stake === '○') push(role, stake, usageView(world, role, dir, kind, arg, duty === 'slumpUse'))
    else if (role === 'front') push(role, stake, frontView(world, dir))
  }
  return { opinions: out, delta: out.reduce((a, o) => a + o.shift, 0) }
}

/** 기용 요청의 ○ 의견: 요청 종류마다 그 요청에 맞는 것을 본다. 부진 중의 분석팀은 운(기대 대비 실제)을 먼저 말한다 */
function usageView(world: World, role: Staff, dir: Direction, kind: AskKind, arg: string | undefined, slump: boolean): View | null {
  const pen = kind === 'role' && arg ? arg as PenRole : null
  if (role === 'coach') return kind === 'start' && dir === 'more' ? coachStart(world) : kind === 'slot' ? coachSlot(world, dir) : pen ? coachRole(world, pen, dir) : coachView(world, dir)
  if (role === 'medical') return pen ? medicalRole(world, pen, dir) : medicalView(world, dir)
  if (role === 'analyst') {
    if (slump) return analystView(world, dir)
    return kind === 'start' && dir === 'more' ? analystStart(world) : kind === 'slot' ? analystSlot(world, dir) : pen ? analystRole(world, pen) : analystView(world, dir)
  }
  return null
}

export const opinionText = (o: Opinion[]): string => o.map(x => `${ROLE_KO[x.role]}: ${x.text}`).join(' · ')

/** 요청에서 의견이 갈렸을 때 내가 한쪽 편을 든 대가: 반대한 사람(결정자와 분석팀 제외)의 신뢰가 깎인다. 갈리지 않았으면 없다 */
export function opposedBy(opinions: Opinion[], decider: string): Staff[] {
  const split = opinions.some(o => o.stance >= 0.5)
  return split ? opinions.filter(o => o.role !== 'analyst' && o.role !== decider && o.stance <= -0.5).map(o => o.role) : []
}

import { WEAR, wearOf } from './wear'
import { clamp } from '../util'
import { fatigueShift } from './coach-effect'
import { coachTone } from './coach-voice'
import { analyticsWeight } from './analytics'
import { npcOf, ROLE_KO } from '../npc/state'
import { STAFF, stakeOf, type Duty, type Staff } from './authority'
import { expectedQuality, expectedTrend, luckGap } from './slump'
import { benchStreak, startedRecently } from './form'
import { levelPerfBonus } from './perf'
import { streakOf } from './streak'
import { optionLimitReached, optionsLeft } from './roster'
import type { World } from './world'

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
export function opinionsFor(world: World, duty: Duty, dir: Direction, arg?: string): { opinions: Opinion[]; delta: number } {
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
    else if (stake === '○') { if (role === 'coach') push(role, stake, coachView(world, dir)); else if (role === 'medical') push(role, stake, medicalView(world, dir)); else if (role === 'analyst') push(role, stake, analystView(world, dir)) }
    else if (role === 'front') push(role, stake, frontView(world, dir))
  }
  return { opinions: out, delta: out.reduce((a, o) => a + o.shift, 0) }
}

export const opinionText = (o: Opinion[]): string => o.map(x => `${ROLE_KO[x.role]}: ${x.text}`).join(' · ')

/** 요청에서 의견이 갈렸을 때 내가 한쪽 편을 든 대가: 반대한 사람(결정자와 분석팀 제외)의 신뢰가 깎인다. 갈리지 않았으면 없다 */
export function opposedBy(opinions: Opinion[], decider: string): Staff[] {
  const split = opinions.some(o => o.stance >= 0.5)
  return split ? opinions.filter(o => o.role !== 'analyst' && o.role !== decider && o.stance <= -0.5).map(o => o.role) : []
}

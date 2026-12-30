import { gradeName } from '../sim/grade'
import { check, withChecks } from './checks'
import { createRng, hashSeed } from '../sim/rng'
import { PITCH_INFO, PITCH_TYPES, REPERTOIRE_SIZE, repertoireOf, repertoireProblem, type PitchFamily, type PitchType, type Repertoire } from '../sim/repertoire'
import { capPraise } from './perf'
import { fromRole } from './news'
import { LEVEL_MEAN } from './generate'
import { LEARN_BASE, LEARN_DONE, LEARN_MAX, LEARN_SIMILAR } from './rules'
import { pitchLine, pitchTotal } from './pitch-stat'
import { coachOf, type Era } from './staff'
import { adjustTrust, remember } from '../npc/state'
import { addNews, type World } from './world'

/** 코치가 권하는 구종 습득·포기. why는 권하는 이유(화면에 그대로 보인다) */
export type PitchOffer = { kind: 'learn' | 'drop'; pitch: PitchType; why: string }

const LIKES: Record<Era, PitchFamily> = { classic: 'fastball', specialist: 'breaking', analytic: 'offspeed' }
const LIKE_BONUS = 3
const nameOf = (t: PitchType) => PITCH_INFO[t].nameKo
/** 구종의 위력 점수: 그 구종의 능력치 배합으로 본 투수의 수준 */
const fit = (p: { pitch: Record<string, number> | null }, t: PitchType): number => {
  const mix = PITCH_INFO[t].mix; let v = 0
  for (const k in mix) v += mix[k as keyof typeof mix]! * p.pitch![k]
  return v
}
/** 새 구종의 시작 숙련도: 20 + 같은 계열에서 가장 숙련된 구종의 40% */
export function startProficiency(rep: Repertoire, t: PitchType): number {
  const same = (Object.keys(rep) as PitchType[]).filter(x => PITCH_INFO[x].family === PITCH_INFO[t].family).map(x => rep[x]!)
  return Math.round(LEARN_BASE + LEARN_SIMILAR * Math.max(0, ...same))
}

/** 이 선수에게 권할 만한 구종 습득·포기. 없으면 null. 결정적이다(같은 상황이면 같은 제안) */
export function pitchCandidate(world: World): PitchOffer | null {
  const p = world.players[world.me.playerId]
  if (p.position !== 'P' || !p.pitch) return null
  const rep = repertoireOf(p), s5 = p.pitchStyles?.s5 ?? 'fastball', have = Object.keys(rep) as PitchType[]
  const [lo, hi] = REPERTOIRE_SIZE[s5], learning = world.me.learning ?? []

  // 포기: 숙련도가 낮거나, 성적이 나쁘거나, 이 구종으로 다친 일이 거듭된 구종 가운데 가장 나쁜 것
  const total = pitchTotal(world), all = pitchLine(total), recentHurt = (t: PitchType) => (world.me.pitchHurt ?? []).filter(h => h.type === t && h.year >= world.year - 1).length
  if (have.length > lo) {
    const mainProf = Math.max(...have.map(t => rep[t]!))
    let worst: { t: PitchType; score: number; why: string } | null = null
    for (const t of have) {
      if (learning.includes(t) || rep[t] === mainProf) continue
      if (repertoireProblem(have.filter(x => x !== t), s5) !== null) continue
      const stat = world.me.pitchStat?.[t], line = stat && pitchLine(stat), reasons: string[] = []
      let score = 0
      if (rep[t]! <= 30) { score += 1; reasons.push(`숙련도가 ${gradeName(rep[t]!)}에 머묾`) }
      if (line && all.avg !== null && line.avg !== null && stat.ab >= 40 && line.avg >= all.avg + 0.05) {
        score += 1 + (line.avg - all.avg - 0.05) * 10
        reasons.push(`피안타율 ${line.avg.toFixed(3).slice(1)}, 전체(${all.avg.toFixed(3).slice(1)})보다 높음`)
      }
      if (line && all.whiff !== null && line.whiff !== null && stat.sw >= 60 && line.whiff <= all.whiff * 0.6) {
        score += 1
        reasons.push(`헛스윙 유도가 거의 없음(${Math.round(line.whiff * 100)}%, 전체 ${Math.round(all.whiff * 100)}%)`)
      }
      if (recentHurt(t) >= 2) { score += 1.5; reasons.push(`이 구종을 던지다 최근 ${recentHurt(t)}번 부상`) }
      if (reasons.length && (!worst || score > worst.score)) worst = { t, score, why: `${nameOf(t)}: ${reasons.join(', ')}` }
    }
    if (worst) return { kind: 'drop', pitch: worst.t, why: worst.why }
  }

  // 습득: 자리가 있고 동시에 익히는 구종이 2개 미만이며, 능력치가 잘 맞는 구종
  if (have.length < hi && learning.length < LEARN_MAX) {
    // 코치의 지도 방식이 어느 계열을 먼저 권하는지만 바꾼다(권할 만한 기준은 그대로): 고전형은 패스트볼, 전문형은 브레이킹, 분석형은 오프스피드
    const like = LIKES[coachOf(world, world.me.teamId).style.pitching]
    const pool = PITCH_TYPES.filter(t => rep[t] === undefined)
      .map(t => ({ t, v: fit(p as never, t) })).sort((a, b) => (b.v + (PITCH_INFO[b.t].family === like ? LIKE_BONUS : 0)) - (a.v + (PITCH_INFO[a.t].family === like ? LIKE_BONUS : 0)) || PITCH_TYPES.indexOf(a.t) - PITCH_TYPES.indexOf(b.t))
    const best = pool.find(x => x.v >= LEVEL_MEAN[world.me.level] + 3)
    if (best) return { kind: 'learn', pitch: best.t, why: `${nameOf(best.t)}: 지금 능력치에 잘 맞는 구종(위력 ${Math.round(best.v)})` }
  }
  return null
}

function acceptPitch(world: World, o: PitchOffer): void {
  const p = world.players[world.me.playerId], rep = (p.repertoire ??= { ...repertoireOf(p) })
  if (o.kind === 'learn') {
    rep[o.pitch] = startProficiency(rep, o.pitch); (world.me.learning ??= []).push(o.pitch)
    addNews(world, `${nameOf(o.pitch)}을(를) 새로 익히기 시작합니다`, 'mine', false, { ...fromRole(world, 'coach'), bio: '' })
  } else {
    delete rep[o.pitch]; world.me.learning = (world.me.learning ?? []).filter(t => t !== o.pitch)
    addNews(world, `${nameOf(o.pitch)}을(를) 더 던지지 않기로 했습니다`, 'mine', false, { ...fromRole(world, 'coach'), bio: '' })
  }
  world.me.pendingPitch = null
}

export function respondPitch(world: World, accept: boolean): void {
  const o = world.me.pendingPitch
  if (!o) return
  if (accept) { acceptPitch(world, o); capPraise(world, () => adjustTrust(world, 'coach', 1)); remember(world, 'coach', `${nameOf(o.pitch)} ${o.kind === 'learn' ? '습득' : '포기'} 제안을 받아들임`) }
  else {
    world.me.pendingPitch = null
    adjustTrust(world, 'coach', -2); remember(world, 'coach', `${nameOf(o.pitch)} ${o.kind === 'learn' ? '습득' : '포기'} 제안을 거절함`)
    addNews(world, '구종 제안을 거절했습니다', 'mine', false, { ...fromRole(world, 'coach'), bio: '' })
  }
}

/** 제안 문장(코치) */
export const pitchOfferLine = (o: PitchOffer): string =>
  o.kind === 'learn' ? withChecks(`코치가 ${nameOf(o.pitch)}을(를) 익혀 보자고 합니다`, check('✓', o.why)) : withChecks(`코치가 ${nameOf(o.pitch)}을(를) 접자고 합니다`, check('✕', o.why))

/** 매일 쌓이는 연습: 익히는 구종은 숙련도가 충분해지면 목록에서 뺀다 */
export function pruneLearning(world: World): void {
  const p = world.players[world.me.playerId]
  if (world.me.learning) world.me.learning = world.me.learning.filter(t => (p.repertoire?.[t] ?? 100) < LEARN_DONE)
}

/** AI 투수의 구종 변화(해마다 비시즌): 가끔 하나를 익히고, 가끔 하나를 접고, 던지는 구종은 조금 숙련된다 */
export function evolveRepertoires(world: World): void {
  for (const p of Object.values(world.players)) {
    if (p.position !== 'P' || !p.pitch || p.id === world.me.playerId) continue
    const rng = createRng(hashSeed(world.seed, 'pitchevo', world.year, p.id))
    const s5 = p.pitchStyles?.s5 ?? 'fastball', rep = (p.repertoire ??= { ...repertoireOf(p) }), have = Object.keys(rep) as PitchType[], [lo, hi] = REPERTOIRE_SIZE[s5]
    const u = rng.next()
    if (u < 0.06 && have.length < hi) {
      const best = PITCH_TYPES.filter(t => rep[t] === undefined).map(t => ({ t, v: fit(p as never, t) })).sort((a, b) => b.v - a.v)[0]
      if (best) rep[best.t] = startProficiency(rep, best.t)
    } else if (u < 0.10 && have.length > lo) {
      const worst = have.filter(t => repertoireProblem(have.filter(x => x !== t), s5) === null).sort((a, b) => rep[a]! - rep[b]!)[0]
      if (worst && rep[worst]! <= 60) delete rep[worst]
    }
    for (const t of Object.keys(rep) as PitchType[]) if (rep[t]! < 80) rep[t] = Math.min(80, rep[t]! + 1)
  }
}

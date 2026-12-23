import { npcOf, ROLE_KO } from '../npc/state'
import { advisers, stakeOf, type Duty, type Staff } from './authority'
import { luckGap } from './slump'
import { streakOf } from './streak'
import { optionLimitReached, optionsLeft } from './roster'
import type { World } from './world'

/** 의견 한 줄: 누가, ○인지 △인지, 요청에 찬성(+)·반대(−)하는 정도(−1~1), 말, 확률에 얹히는 값 */
export type Opinion = { role: Staff; stake: '○' | '△'; stance: number; text: string; shift: number }
export type Direction = 'more' | 'less'
export const OPINION_W = 0.08 // 인물 한 명의 의견이 수락 확률에 얹는 최대치

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** 코치: 몸 상태(피로)로 본다. 더 뛰겠다는 요청에는 피로가 걸리고, 덜 뛰겠다는 요청에는 피로가 이유가 된다 */
function coachView(world: World, dir: Direction): { stance: number; text: string } {
  const f = world.status[world.me.playerId].fatigue
  const more = dir === 'more' ? 1 : -1
  if (f >= 70) return { stance: -more, text: '피로가 많이 쌓여서 무리하는 건 걱정됩니다' }
  if (f >= 55) return { stance: -0.5 * more, text: '몸이 조금 무거운 편입니다' }
  if (f <= 30) return { stance: 0.5 * more, text: '몸 상태가 좋아서 더 뛰어도 됩니다' }
  return { stance: 0, text: '몸 상태는 무난합니다' }
}

/** 분석팀: 타구 질로 계산한 기대 결과와 실제 결과의 차이로 본다. 결과가 나빴어도 내용이 좋으면 기회를 줄 만하고, 결과만 좋았다면 거품이다 */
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

/** 업무와 방향에 대한 ○·△ 의견들과 수락 확률에 더할 값. ●(결정자)의 판단은 기존 공식이 한다 */
export function opinionsFor(world: World, duty: Duty, dir: Direction): { opinions: Opinion[]; delta: number } {
  const out: Opinion[] = []
  for (const role of advisers(duty)) {
    if (role !== 'coach' && role !== 'analyst') continue
    const v = role === 'coach' ? coachView(world, dir) : analystView(world, dir)
    out.push({ role, stake: '○', stance: v.stance, text: v.text, shift: OPINION_W * (0.5 + npcOf(world, role).trust / 100) * v.stance })
  }
  if (stakeOf(duty, 'front') === '△') {
    const v = frontView(world, dir)
    if (v) out.push({ role: 'front', stake: '△', stance: v.stance, text: v.text, shift: OPINION_W * v.stance })
  }
  return { opinions: out, delta: out.reduce((a, o) => a + o.shift, 0) }
}

export const opinionText = (o: Opinion[]): string => o.map(x => `${ROLE_KO[x.role]}: ${x.text}`).join(' · ')

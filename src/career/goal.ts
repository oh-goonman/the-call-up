import type { FieldPosition, Position } from '../sim/types'
import { FIELD_POSITIONS, LEVEL_MEAN } from './generate'
import { overall } from './overall'
import type { World } from './world'
import { keysOf } from '../util'

/** 육성 목표: 구단이 앞으로 맡기려는 자리. 포지션 하나면 그 선수의 전문이다 */
export type Goal = 'C' | '1B' | '2B' | '3B' | 'SS' | 'CF' | 'DH' | 'corner' | 'keystone' | 'infield' | 'cornerOF' | 'outfield' | 'centerline' | 'utility' | 'starter' | 'reliever'

export const GOAL_NAME: Record<Goal, string> = {
  C: '전문 포수', '1B': '전문 1루수', '2B': '전문 2루수', '3B': '전문 3루수', SS: '전문 유격수', CF: '전문 중견수', DH: '전문 지명타자',
  corner: '코너 내야수', keystone: '키스톤 내야수', infield: '내야 유틸리티', cornerOF: '코너 외야수', outfield: '외야 유틸리티',
  centerline: '센터라인 유틸리티', utility: '슈퍼 유틸리티', starter: '선발 투수', reliever: '불펜 투수',
}

/** 그 목표를 이루려면 맡아야 하는 수비 위치 */
export const GOAL_POS: Record<Goal, FieldPosition[]> = {
  C: ['C'], '1B': ['1B'], '2B': ['2B'], '3B': ['3B'], SS: ['SS'], CF: ['CF'], DH: [],
  corner: ['1B', '3B'], keystone: ['2B', 'SS'], infield: ['1B', '2B', '3B', 'SS'], cornerOF: ['LF', 'RF'], outfield: ['LF', 'CF', 'RF'],
  centerline: ['2B', 'SS', 'CF'], utility: ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'], starter: [], reliever: [],
}

/** 연습하는 자리(extra)가 목표 밖이면 그 자리까지 담는 가장 좁은 목표. 담을 목표가 없으면(포수 겸업 등) 그대로 */
export function widenGoal(goal: Goal, extra: FieldPosition[]): Goal {
  if (extra.every(x => GOAL_POS[goal].includes(x))) return goal
  const need = [...GOAL_POS[goal], ...extra]
  return keysOf(GOAL_POS).filter(g => need.every(x => GOAL_POS[g].includes(x)))
    .sort((a, b) => GOAL_POS[a].length - GOAL_POS[b].length)[0] ?? goal
}

const VETERAN = 30, YOUNG = 23, YOUNG_LEAD = 5 // 어린 투수는 체력이 조금 모자라도 선발로 키워 본다
const GAP = 5 // 수비 도구가 레벨 평균보다 이만큼 모자라면 지금 자리만으로는 어렵다고 본다
const STRETCH_AGE = 27

/** 새 게임에서 고른 포지션이 지망 그대로인가: 고른 자리를 모두 담는 가장 좁은 목표가 지망이다. 코너 외야수는 양쪽을 뜻해 한쪽만 골라도 반대쪽을 붙인다 */
export function aimAsChosen(world: World, aim: Goal): boolean {
  const p = world.players[world.me.playerId]
  const extras = FIELD_POSITIONS.filter(x => x !== p.position && (p.posSkill?.[x] ?? 0) > 0)
  return aim !== 'cornerOF' && widenGoal(specialty(world), extras) === aim
}

/** 지금 뛰는 자리의 전문. 진로 재설계는 여기서 넓힌다. 투수는 선발에서 시작한다 */
export function specialty(world: World): Goal {
  const pos = world.players[world.me.playerId].position
  return pos === 'P' ? 'starter' : pos === 'LF' || pos === 'RF' ? 'cornerOF' : pos
}

const TOOLS = {
  SS: { goal: 'keystone', keys: ['fielding', 'arm'], also: '2루' },
  '3B': { goal: 'corner', keys: ['fielding', 'arm'], also: '1루' },
  CF: { goal: 'outfield', keys: ['speed', 'fielding'], also: '코너 외야' },
} as const
const LACK = { fielding: '수비가', arm: '송구가', speed: '주력이' } as const

/** 지금 자리에 필요한 수비 도구가 모자라면 함께 준비할 더 넓은 목표와 그 까닭. 나이·종합과 상관없다 */
export function toolGap(world: World): { goal: Goal; why: string } | null {
  const p = world.players[world.me.playerId]
  const need = TOOLS[p.position as keyof typeof TOOLS]
  const lack = need?.keys.find(k => p.bat![k] <= LEVEL_MEAN[world.me.level] - GAP)
  return lack ? { goal: need.goal, why: `${LACK[lack]} 아쉬워 ${need.also}도 함께 준비합니다` } : null
}

/** 젊은 불펜 투수가 체력이 올라왔고 성적(score)이 좋으면 선발로 늘려 본다 */
export function canStretch(world: World, score: number): boolean {
  const p = world.players[world.me.playerId]
  return world.me.goal === 'reliever' && p.age <= STRETCH_AGE && p.pitch!.stamina >= LEVEL_MEAN[world.me.level] && score >= 1
}

/** 구단이 처음에 잡는 목표. 어리거나 레벨 평균 이상이면 지금 자리, 아니면 여러 자리를 보게 한다 */
export function chooseGoal(world: World): Goal {
  const p = world.players[world.me.playerId], mean = LEVEL_MEAN[world.me.level]
  if (p.position === 'P') return p.pitch!.stamina >= mean - (p.age <= YOUNG ? YOUNG_LEAD : 0) ? 'starter' : 'reliever'
  const pos = p.position, old = p.age >= VETERAN
  if (pos === 'C' || pos === 'DH') return pos
  if (overall(p) >= mean || p.age <= YOUNG) return toolGap(world)?.goal ?? specialty(world)
  if (pos === 'CF') return nextGoal(world, 'CF')!
  if (pos === 'LF' || pos === 'RF') return old ? 'utility' : 'outfield'
  const middle = pos === '2B' || pos === 'SS'
  if (old) return middle ? nextGoal(world, 'keystone')! : 'infield'
  return middle ? 'keystone' : 'corner'
}

/** 새 게임에서 고를 수 있는 지망. 맨 앞이 기본값이고, 넓은 목표는 그 자리를 담은 것만 */
export function aimsFor(position: Position): Goal[] {
  if (position === 'P') return ['starter', 'reliever']
  if (position === 'DH') return ['DH', '1B']
  if (position === 'C') return ['C']
  const own: Goal = position === 'LF' || position === 'RF' ? 'cornerOF' : position
  return [own, ...(['corner', 'keystone', 'infield', 'outfield', 'centerline', 'utility'] as const).filter(g => GOAL_POS[g].includes(position))]
}

/**
 * 감독이 지망을 보고 정하는 첫 목표. why가 있으면 지망 대신 다른 길이다.
 * blocker는 내 자리에서 나보다 확실히 나은 동료의 이름
 */
export function judgeAim(world: World, aim: Goal, blocker?: string): { goal: Goal; why?: string } {
  const p = world.players[world.me.playerId], mean = LEVEL_MEAN[world.me.level]
  if (aim === 'starter') {
    const goal = chooseGoal(world)
    return goal === 'starter' ? { goal } : { goal, why: '체력이 선발로 던지기에 부족합니다' }
  }
  if (p.position === 'DH' && aim === '1B') return p.bat!.fielding > mean - GAP ? { goal: aim } : { goal: 'DH', why: '1루를 맡기기에는 수비가 아쉽습니다' }
  const own = specialty(world)
  // 불펜과 넓은 목표, 달리 갈 데가 없는 포수·지명타자는 그대로 받는다
  if (aim !== own || p.position === 'P' || own === 'C' || own === 'DH') return { goal: aim }
  const gap = toolGap(world)
  const why = gap?.why ?? (p.age > YOUNG && overall(p) < mean ? '아직 그 자리를 맡길 실력은 아닙니다'
    : blocker ? `지금 그 자리에는 ${blocker} 선수가 있습니다` : null)
  if (!why) return { goal: aim }
  const pick = chooseGoal(world)
  return { goal: pick !== own ? pick : nextGoal(world, own)!, why }
}

const NEXT: Partial<Record<Goal, Goal>> = {
  C: '1B', '1B': 'corner', '3B': 'corner', '2B': 'keystone', SS: 'keystone', DH: '1B', corner: 'infield', keystone: 'infield',
  infield: 'utility', centerline: 'utility', CF: 'outfield', cornerOF: 'outfield', outfield: 'utility', starter: 'reliever', // 불펜 → 선발은 canStretch
}
/** 진로를 다시 잡을 때의 다음 목표. 더 갈 데가 없으면 null. 키스톤·중견수는 발과 수비가 레벨 평균 이상이면 센터라인 유틸리티로 넓힌다 */
export function nextGoal(world: World, goal: Goal): Goal | null {
  const bat = world.players[world.me.playerId].bat, mean = LEVEL_MEAN[world.me.level]
  if ((goal === 'keystone' || goal === 'CF') && bat && bat.speed >= mean && bat.fielding >= mean) return 'centerline'
  return NEXT[goal] ?? null
}

import type { FieldPosition } from '../sim/types'
import { LEVEL_MEAN } from './generate'
import { overall } from './overall'
import type { World } from './world'

/** 육성 목표: 구단이 앞으로 맡기려는 자리. 포지션 하나면 그 선수의 전문이다 */
export type Goal = 'C' | '1B' | '2B' | '3B' | 'SS' | 'CF' | 'DH' | 'corner' | 'keystone' | 'infield' | 'cornerOF' | 'outfield' | 'utility' | 'starter' | 'reliever'

export const GOAL_NAME: Record<Goal, string> = {
  C: '전문 포수', '1B': '전문 1루수', '2B': '전문 2루수', '3B': '전문 3루수', SS: '전문 유격수', CF: '전문 중견수', DH: '전문 지명타자',
  corner: '코너 내야수', keystone: '센터라인 내야수', infield: '내야 유틸리티', cornerOF: '코너 외야수', outfield: '외야 유틸리티',
  utility: '내·외야 유틸리티', starter: '선발 투수', reliever: '불펜 투수',
}

/** 그 목표를 이루려면 맡아야 하는 수비 위치 */
export const GOAL_POS: Record<Goal, FieldPosition[]> = {
  C: ['C'], '1B': ['1B'], '2B': ['2B'], '3B': ['3B'], SS: ['SS'], CF: ['CF'], DH: [],
  corner: ['1B', '3B'], keystone: ['2B', 'SS'], infield: ['1B', '2B', '3B', 'SS'], cornerOF: ['LF', 'RF'], outfield: ['LF', 'CF', 'RF'],
  utility: ['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'], starter: [], reliever: [],
}

/** 연습하는 자리(extra)가 목표 밖이면 그 자리까지 담는 가장 좁은 목표. 담을 목표가 없으면(포수 겸업 등) 그대로 */
export function widenGoal(goal: Goal, extra: FieldPosition[]): Goal {
  if (extra.every(x => GOAL_POS[goal].includes(x))) return goal
  const need = [...GOAL_POS[goal], ...extra]
  return (Object.keys(GOAL_POS) as Goal[]).filter(g => need.every(x => GOAL_POS[g].includes(x)))
    .sort((a, b) => GOAL_POS[a].length - GOAL_POS[b].length)[0] ?? goal
}

const VETERAN = 30, YOUNG = 23, YOUNG_LEAD = 5 // 어린 투수는 체력이 조금 모자라도 선발로 키워 본다

/** 레벨 평균 이상이면 지금 자리의 전문, 모자라면 여러 자리를 보게 한다 */
export function chooseGoal(world: World): Goal {
  const p = world.players[world.me.playerId], mean = LEVEL_MEAN[world.me.level]
  if (p.position === 'P') return p.pitch!.stamina >= mean - (p.age <= YOUNG ? YOUNG_LEAD : 0) ? 'starter' : 'reliever'
  const pos = p.position, good = overall(p) >= mean, old = p.age >= VETERAN
  if (pos === 'C' || pos === 'DH') return pos
  if (pos === 'CF') return good ? 'CF' : 'outfield'
  if (pos === 'LF' || pos === 'RF') return good ? 'cornerOF' : old ? 'utility' : 'outfield'
  if (good) return pos
  if (old) return 'infield'
  return pos === '2B' || pos === 'SS' ? 'keystone' : 'corner'
}

const NEXT: Partial<Record<Goal, Goal>> = {
  C: '1B', '1B': 'corner', '3B': 'corner', '2B': 'keystone', SS: 'keystone', DH: '1B', corner: 'infield', keystone: 'infield',
  infield: 'utility', CF: 'outfield', cornerOF: 'outfield', outfield: 'utility', starter: 'reliever', reliever: 'starter',
}
/** 진로를 다시 잡을 때의 다음 목표. 더 갈 데가 없으면 null */
export const nextGoal = (goal: Goal): Goal | null => NEXT[goal] ?? null

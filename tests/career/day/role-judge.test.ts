import { judge } from '../../../src/career/debut'
import { LEVEL_MEAN } from '../../../src/career/generate'
import { shareRole } from '../../../src/career/level-goals'
import type { World } from '../../../src/career/world'
import { newWorld } from '../../support/career'

/** 내 선수의 나이와 타격 능력치(모두 같은 값)를 정한다. 기록이 없어 성적 보정은 0이다 */
function me(w: World, age: number, rating: number): void {
  const p = w.players[w.me.playerId]
  p.age = age
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = rating
}

test('33세 이상: 평균 이상이면 실전 투입, 못 미치면 진로 재설계. 역할은 기용 몫을 따른다', () => {
  const w = newWorld(1), mean = LEVEL_MEAN[w.me.level]
  me(w, 34, mean + 2)
  expect(judge(w, 'season')).toEqual({ role: shareRole(w), plan: 'play' })
  me(w, 34, 20)
  expect(judge(w, 'season')).toEqual({ role: 'specialist', plan: 'convert' })
})

test('부상 복귀는 재정비이고 역할은 기용 몫을 따른다', () => {
  const w = newWorld(1)
  me(w, 37, LEVEL_MEAN[w.me.level] + 2)
  w.me.role = { role: 'core', plan: 'play', teamId: w.me.teamId, level: w.me.level, year: w.year }
  expect(judge(w, 'injury')).toEqual({ role: shareRole(w), plan: 'rebuild' })
})

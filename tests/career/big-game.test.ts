import { expect, test } from 'vitest'
import { TEAMS } from '../../src/data/teams'
import { bigGameBoost } from '../../src/career/big-game'
import type { ScheduledGame } from '../../src/career/schedule'
import { BIG_GAME_BOOST, mentalOf } from '../../src/career/style'
import { clubKey, type CareerStyle, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const other = (w: World) => TEAMS.find(t => t.id !== w.me.teamId)!.id
const home = (w: World): ScheduledGame => ({ level: 'MLB', home: w.me.teamId, away: other(w) })
const away = (w: World): ScheduledGame => ({ level: 'MLB', home: other(w), away: w.me.teamId })
/** 내 팀은 mine, 나머지 MLB 구단은 rest 성적으로 맞춘다 */
function table(w: World, mine: [number, number], rest: [number, number]): void {
  for (const t of TEAMS) {
    const [x, y] = t.id === w.me.teamId ? mine : rest
    w.standings[clubKey(t.id, 'MLB')] = { w: x, l: y, rs: 0, ra: 0 }
  }
}
const big = (style?: CareerStyle) => { const w = newWorld(1); w.me.careerStyle = style; table(w, [60, 60], [60, 60]); return w }

test('큰경기형은 멘탈 표에서 감이 오를 때 ×0.9만 대가로 가진다', () => {
  const m = mentalOf(big('bigGame'), big('bigGame').me.playerId)
  expect(m).toMatchObject({ bigGame: true, gainUp: 0.9, gain: 1, slump: 1, rest: 1 })
  expect(mentalOf(big('steady'), big('steady').me.playerId).bigGame).toBeUndefined()
})

test('큰경기형이 아니면 포스트시즌에도 가산이 없다', () => {
  expect(bigGameBoost(big('steady'), home(big()), true)).toBe(0)
  expect(bigGameBoost(big(), home(big()), true)).toBe(0)
})

test('포스트시즌 경기는 +3, 평범한 정규시즌 경기는 0', () => {
  const w = big('bigGame')
  expect(bigGameBoost(w, home(w), true)).toBe(BIG_GAME_BOOST)
  expect(bigGameBoost(w, home(w), false)).toBe(0)
})

test('내 팀 경기가 아니면 0', () => {
  const w = big('bigGame')
  const g: ScheduledGame = { level: 'MLB', home: TEAMS[0].id === w.me.teamId ? TEAMS[1].id : TEAMS[0].id, away: TEAMS[2].id === w.me.teamId ? TEAMS[3].id : TEAMS[2].id }
  expect(bigGameBoost(w, g, true)).toBe(0)
})

test('개막전과 올해 마지막 홈경기', () => {
  const w = big('bigGame')
  table(w, [0, 0], [0, 0]); expect(bigGameBoost(w, away(w), false)).toBe(BIG_GAME_BOOST)   // 개막전은 원정이어도
  table(w, [60, 60], [60, 60])
  w.schedule = []                                                                          // 남은 홈경기 없음
  expect(bigGameBoost(w, home(w), false)).toBe(BIG_GAME_BOOST)
  expect(bigGameBoost(w, away(w), false)).toBe(0)
})

test('시즌 막판 진출선 2경기 차 이내면 +3, 멀면 0', () => {
  const w = big('bigGame')
  table(w, [61, 61], [61, 61]); expect(bigGameBoost(w, home(w), false)).toBe(BIG_GAME_BOOST) // 마지막 40경기 안, 모두 같은 성적
  table(w, [58, 64], [61, 61]); expect(bigGameBoost(w, home(w), false)).toBe(0)              // 진출선에서 3경기 뒤
  table(w, [63, 59], [61, 61]); expect(bigGameBoost(w, home(w), false)).toBe(BIG_GAME_BOOST) // 진출선을 2경기 앞
  table(w, [60, 60], [60, 60]); expect(bigGameBoost(w, home(w), false)).toBe(0)              // 아직 120경기: 막판이 아니다
})

test('시즌 막판 매직넘버가 3 이하면 +3, 이미 확정이면 0', () => {
  const w = big('bigGame')
  table(w, [100, 22], [60, 62]); expect(bigGameBoost(w, home(w), false)).toBe(BIG_GAME_BOOST) // 163-100-62 = 1
  table(w, [100, 22], [60, 70]); expect(bigGameBoost(w, home(w), false)).toBe(0)              // 이미 넘음
  table(w, [100, 22], [60, 55]); expect(bigGameBoost(w, home(w), false)).toBe(0)              // 163-100-55 = 8
})

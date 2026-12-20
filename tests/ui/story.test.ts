import { expect, test } from 'vitest'
import { requestRetire } from '../../src/career/career'
import { retireUnsigned } from '../../src/career/offseason'
import { emptyStat, type SeasonLine } from '../../src/career/world'
import type { Level } from '../../src/data/teams'
import { careerCard, endNotice, scenes } from '../../src/ui/story'
import { newWorld } from '../career/fixtures'

const line = (year: number, teamId: string, level: Level, g: number, h: number, hr: number): SeasonLine => {
  const stat = emptyStat()
  stat.g = g; Object.assign(stat.bat, { pa: g * 4, ab: g * 4, h, hr, rbi: hr * 3 })
  return { year, teamId, level, stat }
}

const career = () => {
  const w = newWorld(1)
  w.me.seasons = [line(2027, 'SF', 'A', 100, 100, 5), line(2028, 'SF', 'MLB', 100, 90, 10), line(2029, 'LAD', 'MLB', 140, 160, 30)]
  w.me.splits = [...w.me.seasons]
  w.year = 2029
  w.players[w.me.playerId].age = 21
  return w
}

test('끝난 이유와 나이가 남는다', () => {
  const own = newWorld(1); requestRetire(own)
  expect(own.me.end).toMatchObject({ reason: 'own', year: own.year, age: own.players[own.me.playerId].age })
  const unsigned = newWorld(1); retireUnsigned(unsigned, () => {})
  expect(unsigned.me.end!.reason).toBe('unsigned')
  expect(endNotice(unsigned)).toContain('계약하자는 구단이 없었습니다.')
})

test('장면: 첫 입단 나이, 데뷔까지, 최고의 해, 통산. 기록이 없는 장면은 뺀다', () => {
  const w = career()
  requestRetire(w)
  const all = scenes(w)
  expect(all.map(s => s.title)).toEqual(['첫 입단', 'MLB 데뷔까지', '최고의 해', '입었던 유니폼', 'MLB 통산', '미국에서의 시간'])
  expect(all[0].big).toBe('19세')
  expect(all[1].big).toBe('1년')
  expect(all[2].big).toBe('2029')
  expect(all[3].big).toBe('2개')
  expect(all[4].big).toBe('240경기')
  expect(all[5].big).toBe('3년')
})

test('수상은 가장 큰 것 하나를 크게, 같은 상은 횟수로 묶는다', () => {
  const w = career()
  w.me.awards = ['2028 AL 골드글러브', '2028 NL MVP', '2029 NL MVP']
  requestRetire(w)
  const s = scenes(w).find(s => s.title === '수상')!
  expect(s.big).toBe('MVP 2회')
  expect(s.small).toEqual(['골드글러브 1회'])
})

test('MLB에 못 오르면 마이너 기록이고, 구단은 오래 뛴 5곳까지', () => {
  const w = newWorld(1)
  w.me.seasons = ['SF', 'LAD', 'SD', 'NYY', 'BOS', 'ATL', 'CHC'].map((id, i) => line(2027 + i, id, 'AA', 10 + i, 3, 0))
  w.me.splits = [...w.me.seasons]
  w.year = 2033
  requestRetire(w)
  const card = careerCard(w)
  expect(card.totalTitle).toBe('마이너 통산')
  expect(card.clubs.rows).toHaveLength(5)
  expect(card.clubs.more).toBe(2)
  expect(card.clubs.rows.map(r => r.teamId)).toEqual(['SD', 'NYY', 'BOS', 'ATL', 'CHC'])
})

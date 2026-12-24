import { PARK_LIST, PARK_NAMES, clubsAt, parkNameOf } from '../../src/data/ballparks'
import { LEVELS, TEAMS } from '../../src/data/teams'

test('30개 구단 모두 여섯 레벨의 구장 이름이 있다', () => {
  expect(Object.keys(PARK_NAMES).sort()).toEqual(TEAMS.map(t => t.id).sort())
  for (const t of TEAMS) for (const lv of LEVELS) expect(parkNameOf(t.id, lv).length).toBeGreaterThan(3)
})
test('같은 구장을 쓰는 곳은 정해진 아홉 군데뿐이고, 그 밖의 구장 이름은 겹치지 않는다', () => {
  const shared = PARK_LIST.map(p => [p, clubsAt(p).map(c => `${c.teamId}:${c.level}`).sort()] as const).filter(([, c]) => c.length > 1)
  expect(Object.fromEntries(shared)).toEqual({
    'CACTI Park of the Palm Beaches': ['HOU:ROK', 'WSH:ROK'],
    'Camelback Ranch': ['CWS:ROK', 'LAD:ROK'],
    'Clover Park': ['NYM:A', 'NYM:ROK'],
    'Goodyear Ballpark': ['CIN:ROK', 'CLE:ROK'],
    'Peoria Sports Complex': ['SD:ROK', 'SEA:ROK'],
    'Roger Dean Chevrolet Stadium': ['MIA:A', 'MIA:ROK', 'STL:A', 'STL:ROK'],
    'Salt River Fields at Talking Stick': ['ARI:ROK', 'COL:ROK'],
    'Surprise Stadium': ['KC:ROK', 'TEX:ROK'],
    'Sutter Health Park': ['ATH:MLB', 'SF:AAA'],
  })
  expect(PARK_LIST).toHaveLength(169)
})
test('메이저 구장은 30개 구단이 서로 다르다(애슬레틱스 구장은 자이언츠 AAA와 같다)', () => {
  expect(new Set(TEAMS.map(t => parkNameOf(t.id, 'MLB'))).size).toBe(30)
})

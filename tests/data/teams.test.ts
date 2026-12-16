import { TEAMS, teamDisplayName, NATIONALITY_WEIGHTS, CREATABLE_NATIONS, NATIONALITY_KO, type Nationality } from '../../src/data/teams'

test('30개 팀, 리그별 15, 지구별 5', () => {
  expect(TEAMS).toHaveLength(30)
  expect(TEAMS.filter(t => t.league === 'AL')).toHaveLength(15)
  for (const lg of ['AL', 'NL'] as const) for (const d of ['East', 'Central', 'West'] as const)
    expect(TEAMS.filter(t => t.league === lg && t.division === d)).toHaveLength(5)
  expect(new Set(TEAMS.map(t => t.id)).size).toBe(30)
})
test('산하 팀 표기', () => {
  expect(teamDisplayName('LAD', 'AAA')).toBe('LA 다저스 산하 AAA')
  expect(teamDisplayName('LAD', 'A+')).toBe('LA 다저스 산하 하이A')
  expect(teamDisplayName('LAD', 'A')).toBe('LA 다저스 산하 싱글A')
  expect(teamDisplayName('LAD', 'ROK')).toBe('LA 다저스 산하 루키')
  expect(teamDisplayName('LAD', 'MLB')).toBe('LA 다저스')
})
test('새 게임에서 고를 수 있는 국적은 정한 10개국', () => {
  expect(CREATABLE_NATIONS.map(n => NATIONALITY_KO[n])).toEqual(['미국', '캐나다', '푸에르토리코', '도미니카공화국', '베네수엘라', '일본', '대한민국', '쿠바', '대만', '멕시코'])
})

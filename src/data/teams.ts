export type Level = 'ROK' | 'A' | 'A+' | 'AA' | 'AAA' | 'MLB'
export const LEVELS: readonly Level[] = ['ROK', 'A', 'A+', 'AA', 'AAA', 'MLB']
export const LEVEL_NAME_KO: Record<Exclude<Level, 'MLB'>, string> = {
  ROK: '루키', A: '싱글A', 'A+': '하이A', AA: '더블A', AAA: '트리플A',
}
const AFFILIATE_LABEL: Record<Exclude<Level, 'MLB'>, string> = {
  ROK: '루키', A: '싱글A', 'A+': '하이A', AA: 'AA', AAA: 'AAA',
}

export type Roof = 'open' | 'retractable' | 'dome'
export type Climate = 'cold' | 'mild' | 'hot'
export type Team = {
  id: string; nameKo: string; league: 'AL' | 'NL'; division: 'East' | 'Central' | 'West'; roof: Roof; climate: Climate
  tz: number // 동부 기준 서쪽으로 몇 시간
}

const WEST: Record<string, number> = {
  CWS: 1, KC: 1, MIN: 1, HOU: 1, TEX: 1, CHC: 1, MIL: 1, STL: 1,
  COL: 2, ARI: 2,
  ATH: 3, LAA: 3, SEA: 3, LAD: 3, SD: 3, SF: 3,
}
const t = (id: string, nameKo: string, league: Team['league'], division: Team['division'], roof: Roof, climate: Climate): Team =>
  ({ id, nameKo, league, division, roof, climate, tz: WEST[id] ?? 0 })

export const TEAMS: readonly Team[] = [
  t('BAL', '볼티모어 오리올스', 'AL', 'East', 'open', 'mild'),
  t('BOS', '보스턴 레드삭스', 'AL', 'East', 'open', 'cold'),
  t('NYY', '뉴욕 양키스', 'AL', 'East', 'open', 'cold'),
  t('TB', '탬파베이 레이스', 'AL', 'East', 'dome', 'hot'),
  t('TOR', '토론토 블루제이스', 'AL', 'East', 'retractable', 'cold'),
  t('CWS', '시카고 화이트삭스', 'AL', 'Central', 'open', 'cold'),
  t('CLE', '클리블랜드 가디언스', 'AL', 'Central', 'open', 'cold'),
  t('DET', '디트로이트 타이거스', 'AL', 'Central', 'open', 'cold'),
  t('KC', '캔자스시티 로열스', 'AL', 'Central', 'open', 'mild'),
  t('MIN', '미네소타 트윈스', 'AL', 'Central', 'open', 'cold'),
  t('ATH', '애슬레틱스', 'AL', 'West', 'open', 'hot'),
  t('HOU', '휴스턴 애스트로스', 'AL', 'West', 'retractable', 'hot'),
  t('LAA', 'LA 에인절스', 'AL', 'West', 'open', 'hot'),
  t('SEA', '시애틀 매리너스', 'AL', 'West', 'retractable', 'mild'),
  t('TEX', '텍사스 레인저스', 'AL', 'West', 'retractable', 'hot'),
  t('ATL', '애틀랜타 브레이브스', 'NL', 'East', 'open', 'hot'),
  t('MIA', '마이애미 말린스', 'NL', 'East', 'retractable', 'hot'),
  t('NYM', '뉴욕 메츠', 'NL', 'East', 'open', 'cold'),
  t('PHI', '필라델피아 필리스', 'NL', 'East', 'open', 'mild'),
  t('WSH', '워싱턴 내셔널스', 'NL', 'East', 'open', 'mild'),
  t('CHC', '시카고 컵스', 'NL', 'Central', 'open', 'cold'),
  t('CIN', '신시내티 레즈', 'NL', 'Central', 'open', 'mild'),
  t('MIL', '밀워키 브루어스', 'NL', 'Central', 'retractable', 'cold'),
  t('PIT', '피츠버그 파이리츠', 'NL', 'Central', 'open', 'cold'),
  t('STL', '세인트루이스 카디널스', 'NL', 'Central', 'open', 'mild'),
  t('ARI', '애리조나 다이아몬드백스', 'NL', 'West', 'retractable', 'hot'),
  t('COL', '콜로라도 로키스', 'NL', 'West', 'open', 'mild'),
  t('LAD', 'LA 다저스', 'NL', 'West', 'open', 'hot'),
  t('SD', '샌디에이고 파드리스', 'NL', 'West', 'open', 'mild'),
  t('SF', '샌프란시스코 자이언츠', 'NL', 'West', 'open', 'mild'),
]

export const teamById = (id: string): Team => TEAMS.find(t => t.id === id)!

export function teamDisplayName(teamId: string, level: Level): string {
  const team = TEAMS.find(x => x.id === teamId)
  if (!team) throw new Error(`unknown team ${teamId}`)
  return level === 'MLB' ? team.nameKo : `${team.nameKo} 산하 ${AFFILIATE_LABEL[level]}`
}

export type Nationality = 'USA' | 'DOM' | 'VEN' | 'CUB' | 'MEX' | 'PUR' | 'CAN' | 'PAN' | 'COL' | 'KOR' | 'JPN' | 'TPE'
  | 'NED' | 'ITA' | 'ISR' | 'GBR' | 'CZE' | 'AUS' | 'BRA' | 'NCA' | 'ESP' | 'CHN'
export const NATIONALITY_WEIGHTS: Record<Nationality, number> = {
  USA: 69.6, DOM: 11, VEN: 8, CUB: 2, MEX: 2, PUR: 2, CAN: 1.5, PAN: 1, COL: 1, KOR: 0.75, JPN: 0.75, TPE: 0.4,
  NED: 0, ITA: 0, ISR: 0, GBR: 0, CZE: 0, AUS: 0, BRA: 0, NCA: 0, ESP: 0, CHN: 0, // 국제대회 임시 선수로만 나온다
}

/** 새 게임에서 고를 수 있는 국적. 나머지는 NPC 선수에게만 있다 */
export const CREATABLE_NATIONS: Nationality[] = ['USA', 'CAN', 'PUR', 'DOM', 'VEN', 'JPN', 'KOR', 'CUB', 'TPE', 'MEX']

export const NATIONALITY_KO: Record<Nationality, string> = {
  USA: '미국', DOM: '도미니카공화국', VEN: '베네수엘라', CUB: '쿠바', MEX: '멕시코', PUR: '푸에르토리코',
  CAN: '캐나다', PAN: '파나마', COL: '콜롬비아', KOR: '대한민국', JPN: '일본', TPE: '대만',
  NED: '네덜란드', ITA: '이탈리아', ISR: '이스라엘', GBR: '영국', CZE: '체코', AUS: '호주', BRA: '브라질', NCA: '니카라과', ESP: '스페인', CHN: '중국',
}

import type { Nationality } from './teams'

/** 메이저 밖 프로 리그. 은퇴 뒤 타국 리그 도전, 해외 리그 출신 입단, 리그 엠블럼이 같은 표를 쓴다 */
export type LeagueId = 'kbo' | 'npb' | 'cpbl' | 'lmb' | 'lidom' | 'lvbp' | 'lbprc' | 'snb' | 'cbl'
export type League = {
  id: LeagueId; nation: Nationality; country: string; short: string; color: string
  home?: string   // 대표팀 후보 리그(HOME_LEAGUES)에서 쓰는 이름. 저장된 리그 선수의 league 값이라 바꾸지 않는다
}

export const LEAGUES: readonly League[] = [
  { id: 'kbo', nation: 'KOR', country: '한국', short: 'KBO', color: '#0b2c6b', home: 'KBO' },
  { id: 'npb', nation: 'JPN', country: '일본', short: 'NPB', color: '#1d2a5b', home: 'NPB' },
  { id: 'cpbl', nation: 'TPE', country: '대만', short: 'CPBL', color: '#0a5a3c', home: 'CPBL' },
  { id: 'lmb', nation: 'MEX', country: '멕시코', short: 'LMB', color: '#9b1c1c', home: '멕시코 리그' },
  { id: 'lidom', nation: 'DOM', country: '도미니카공화국', short: 'LIDOM', color: '#002d62', home: '도미니카 리그' },
  { id: 'lvbp', nation: 'VEN', country: '베네수엘라', short: 'LVBP', color: '#1f2f5c', home: '베네수엘라 리그' },
  { id: 'lbprc', nation: 'PUR', country: '푸에르토리코', short: 'LBPRC', color: '#1b2a57', home: '푸에르토리코 리그' },
  { id: 'snb', nation: 'CUB', country: '쿠바', short: 'SNB', color: '#002a8f', home: '쿠바 리그' },
  { id: 'cbl', nation: 'CAN', country: '캐나다', short: 'CBL', color: '#b91c1c' },
]

export const leagueById = (id: string): League | undefined => LEAGUES.find(l => l.id === id)

/** 해외 리그 출신 자유계약으로 들어올 수 있는 리그와 국적(포스팅 경로가 없는 나라) */
export const OVERSEAS_LEAGUES: readonly LeagueId[] = ['npb', 'kbo', 'lmb', 'cpbl']
export const OVERSEAS_NATIONS: readonly Nationality[] = ['USA', 'CAN', 'PUR', 'DOM', 'VEN', 'CUB']

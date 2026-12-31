/** 비시즌에 구단 밖에서 뛰는 리그: 애리조나 가을 리그와 윈터리그. 진행은 afl.ts가 같이 한다 */
export type WinterLeague = 'dom' | 'ven'
export type LeagueKey = 'afl' | WinterLeague

type League = {
  name: string; short: string
  teams: readonly string[]
  rounds: readonly string[]                 // 정규 경기 뒤의 라운드. 3개면 6팀, 2개면 상위 4팀이 오른다
  start: [month: number, day: number]
}

export const LEAGUES: Record<LeagueKey, League> = {
  afl: {
    name: '애리조나 가을 리그', short: 'AFL', rounds: ['1라운드', '4강', '결승'], start: [10, 3],
    teams: ['글렌데일 데저트도그스', '메사 솔라삭스', '피오리아 하벨리나스', '솔트리버 래프터스', '스코츠데일 스콜피언스', '서프라이즈 사와로스'],
  },
  dom: {
    name: '도미니카 윈터리그', short: '도미니카', rounds: ['4강', '결승'], start: [10, 15],
    teams: ['티그레스 델 리세이', '아길라스 시바에냐스', '토로스 델 에스테', '에스트레야스 오리엔탈레스', '히간테스 델 시바오', '레오네스 델 에스코히도'],
  },
  ven: {
    name: '베네수엘라 윈터리그', short: '베네수엘라', rounds: ['4강', '결승'], start: [10, 15],
    teams: ['아길라스 델 술리아', '카르데날레스 데 라라', '카리베스 데 안소아테기', '레오네스 델 카라카스', '나베간테스 델 마가야네스', '브라보스 데 마르가리타', '티부로네스 데 라과이라', '티그레스 데 아라과'],
  },
}

export const leagueKey = (s: { league?: WinterLeague }): LeagueKey => s.league ?? 'afl'
/** 경기 기록에 남는 팀 id: 'afl-2', 'dom-0' */
export const fallTeamId = (key: LeagueKey, team: number): string => `${key}-${team}`
export function parseFallTeam(id: string): { key: LeagueKey; team: number } | null {
  const m = /^(afl|dom|ven)-(\d+)$/.exec(id)
  return m ? { key: m[1] as LeagueKey, team: Number(m[2]) } : null
}

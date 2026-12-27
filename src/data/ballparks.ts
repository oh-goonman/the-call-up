import type { Level } from './teams'

/**
 * 구단·레벨별 홈 구장 이름(영문 표기, 2026년 기준). 구장 이름이 같으면 같은 구장이다(구장 윤곽·날씨 같은 구장 데이터는 이름으로 묶는다).
 * 같은 구장을 쓰는 곳: 애슬레틱스(메이저)와 자이언츠(AAA), 마이애미·세인트루이스의 싱글A와 루키(네 구단이 한 구장),
 * 메츠 싱글A와 루키, 그리고 같은 스프링캠프 단지를 쓰는 루키 팀들.
 * 마이너 구장의 이름만 실제 이름이고, 구장의 윤곽(거리·담장)은 가상 유형이다(docs/guide/06-경기-시뮬레이션.md의 구장 자료).
 */
export const PARK_NAMES: Record<string, Record<Level, string>> = {
  NYY: { MLB: "Yankee Stadium", AAA: "PNC Field", AA: "TD Bank Ballpark", "A+": "Heritage Financial Park", A: "George M. Steinbrenner Field", ROK: "Himes Complex" },
  BOS: { MLB: "Fenway Park", AAA: "Polar Park", AA: "Delta Dental Park at Hadlock Field", "A+": "Fluor Field", A: "Carilion Clinic Field at Salem Memorial Ballpark", ROK: "JetBlue Park at Fenway South" },
  BAL: { MLB: "Oriole Park at Camden Yards", AAA: "Harbor Park", AA: "Prince George’s Stadium", "A+": "Nymeo Field at Harry Grove Stadium", A: "Arthur W. Perdue Stadium", ROK: "Ed Smith Stadium" },
  TOR: { MLB: "Rogers Centre", AAA: "Sahlen Field", AA: "Delta Dental Stadium", "A+": "Rogers Field at Nat Bailey Stadium", A: "TD Ballpark", ROK: "Bobby Mattick Training Center" },
  TB: { MLB: "Tropicana Field", AAA: "Durham Bulls Athletic Park", AA: "Riverwalk Stadium", "A+": "Bowling Green Ballpark", A: "Joseph P. Riley Jr. Ballpark", ROK: "Charlotte Sports Park" },
  CWS: { MLB: "Rate Field", AAA: "Truist Field", AA: "Regions Field", "A+": "Truist Stadium", A: "Atrium Health Ballpark", ROK: "Camelback Ranch" },
  CLE: { MLB: "Progressive Field", AAA: "Huntington Park", AA: "7 17 Credit Union Park", "A+": "Classic Auto Group Park", A: "City Stadium", ROK: "Goodyear Ballpark" },
  DET: { MLB: "Comerica Park", AAA: "Fifth Third Field", AA: "UPMC Park", "A+": "LMCU Ballpark", A: "Joker Marchant Stadium", ROK: "TigerTown Complex" },
  KC: { MLB: "Kauffman Stadium", AAA: "Werner Park", AA: "Arvest Ballpark", "A+": "Modern Woodmen Park", A: "Segra Park", ROK: "Surprise Stadium" },
  MIN: { MLB: "Target Field", AAA: "CHS Field", AA: "Equity Bank Park", "A+": "Veterans Memorial Stadium", A: "Hammond Stadium", ROK: "Lee Health Sports Complex" },
  HOU: { MLB: "Daikin Park", AAA: "Constellation Field", AA: "Whataburger Field", "A+": "HomeTrust Park", A: "Segra Stadium", ROK: "CACTI Park of the Palm Beaches" },
  LAA: { MLB: "Angel Stadium", AAA: "The Ballpark at America First Square", AA: "Toyota Field", "A+": "Gesa Stadium", A: "LoanMart Field", ROK: "Tempe Diablo Stadium" },
  ATH: { MLB: "Sutter Health Park", AAA: "Las Vegas Ballpark", AA: "Momentum Bank Ballpark", "A+": "Jackson Field", A: "Banner Island Ballpark", ROK: "Fitch Park" },
  SEA: { MLB: "T-Mobile Park", AAA: "Cheney Stadium", AA: "Dickey-Stephens Park", "A+": "Everett Memorial Stadium", A: "San Manuel Stadium", ROK: "Peoria Sports Complex" },
  TEX: { MLB: "Globe Life Field", AAA: "Dell Diamond", AA: "Riders Field", "A+": "Fifth Third Park", A: "L.P. Frans Stadium", ROK: "Surprise Stadium" },
  ATL: { MLB: "Truist Park", AAA: "Gwinnett Field", AA: "Synovus Park", "A+": "AdventHealth Stadium", A: "SRP Park", ROK: "CoolToday Park" },
  MIA: { MLB: "loanDepot park", AAA: "Bragan Field at VyStar Ballpark", AA: "Blue Wahoos Stadium", "A+": "ABC Supply Stadium", A: "Roger Dean Chevrolet Stadium", ROK: "Roger Dean Chevrolet Stadium" },
  NYM: { MLB: "Citi Field", AAA: "NBT Bank Stadium", AA: "Mirabito Stadium", "A+": "Maimonides Park", A: "Clover Park", ROK: "Clover Park" },
  PHI: { MLB: "Citizens Bank Park", AAA: "Coca-Cola Park", AA: "FirstEnergy Stadium", "A+": "ShoreTown Ballpark", A: "BayCare Ballpark", ROK: "Carpenter Complex" },
  WSH: { MLB: "Nationals Park", AAA: "ESL Ballpark", AA: "FNB Field", "A+": "Frawley Stadium", A: "Virginia Credit Union Stadium", ROK: "CACTI Park of the Palm Beaches" },
  CHC: { MLB: "Wrigley Field", AAA: "Principal Park", AA: "Covenant Health Park", "A+": "Four Winds Field", A: "Pelicans Ballpark", ROK: "Sloan Park" },
  CIN: { MLB: "Great American Ball Park", AAA: "Louisville Slugger Field", AA: "Erlanger Park", "A+": "Day Air Ballpark", A: "Jackie Robinson Ballpark", ROK: "Goodyear Ballpark" },
  MIL: { MLB: "American Family Field", AAA: "First Horizon Park", AA: "Keesler Federal Park", "A+": "Neuroscience Group Field", A: "Wilson Ballpark", ROK: "American Family Fields of Phoenix" },
  PIT: { MLB: "PNC Park", AAA: "Victory Field", AA: "Peoples Natural Gas Field", "A+": "First National Bank Field", A: "LECOM Park", ROK: "Pirate City" },
  STL: { MLB: "Busch Stadium", AAA: "AutoZone Park", AA: "Route 66 Stadium", "A+": "Dozer Park", A: "Roger Dean Chevrolet Stadium", ROK: "Roger Dean Chevrolet Stadium" },
  ARI: { MLB: "Chase Field", AAA: "Greater Nevada Field", AA: "HODGETOWN", "A+": "Hillsboro Ballpark", A: "Valley Strong Ballpark", ROK: "Salt River Fields at Talking Stick" },
  COL: { MLB: "Coors Field", AAA: "Isotopes Park", AA: "Dunkin' Park", "A+": "Avista Stadium", A: "Chukchansi Park", ROK: "Salt River Fields at Talking Stick" },
  LAD: { MLB: "Dodger Stadium", AAA: "Chickasaw Bricktown Ballpark", AA: "ONEOK Field", "A+": "Dow Diamond", A: "ONT Field", ROK: "Camelback Ranch" },
  SD: { MLB: "Petco Park", AAA: "Southwest University Park", AA: "Nelson W. Wolff Municipal Stadium", "A+": "Parkview Field", A: "The Diamond", ROK: "Peoria Sports Complex" },
  SF: { MLB: "Oracle Park", AAA: "Sutter Health Park", AA: "CarMax Park", "A+": "PK Park", A: "Excite Ballpark", ROK: "Scottsdale Stadium" },
}

export const parkNameOf = (teamId: string, level: Level): string => PARK_NAMES[teamId][level]

/** 서로 다른 구장 이름 전체 */
export const PARK_LIST: string[] = [...new Set(Object.values(PARK_NAMES).flatMap(p => Object.values(p)))].sort()

/** 그 구장을 홈으로 쓰는 구단·레벨 */
export function clubsAt(park: string): { teamId: string; level: Level }[] {
  const out: { teamId: string; level: Level }[] = []
  for (const [teamId, p] of Object.entries(PARK_NAMES)) for (const [level, name] of Object.entries(p)) if (name === park) out.push({ teamId, level: level as Level })
  return out
}

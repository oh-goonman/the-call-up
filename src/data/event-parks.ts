import type { ParkGeometry } from './parks-geometry'
import { createRng, hashSeed } from '../sim/rng'
import type { LeagueKey } from '../career/fall-leagues'

/**
 * 메이저 밖 대회의 구장: AFL(애리조나 스프링캠프 구장, 실외)과 국가대표 대회(돔과 열대 실외 구장).
 * 치수는 공개된 좌·좌중·중·우중·우 거리로 근사하고(담장 높이 8피트 안팎), 방위는 모르면 45°로 둔다.
 */
export type EventPark = { name: string; geometry: ParkGeometry; indoor: boolean; temp: [number, number] }   // temp: 실외면 그 무렵 기온(°C) 범위

/** 좌우 파울 라인·좌우중간·중앙 거리와 담장 높이로 7점 윤곽을 만든다(좌우 대칭) */
function park(line: number, alley: number, cf: number, altitudeM: number, height = 8, right = { line, alley }): ParkGeometry {
  const mid = (l: number, a: number) => Math.round(l + (a - l) * 0.65)
  const dist = [line, mid(line, alley), alley, cf, right.alley, mid(right.line, right.alley), right.line]
  return { dist, height: dist.map(() => height), altitudeM, azimuthDeg: 45, azimuthEstimated: true, deepest: cf, highest: height, wallBounce: 'normal' }
}

/** AFL 여섯 팀의 홈 구장(AFL_TEAMS 순서). 10~11월 애리조나: 건조하고 따뜻하며 해발 300~400m */
export const AFL_PARKS: EventPark[] = [
  { name: '캐멀백 랜치', geometry: park(345, 375, 400, 330), indoor: false, temp: [18, 30] },
  { name: '슬론 파크', geometry: park(360, 390, 410, 380), indoor: false, temp: [18, 30] },
  { name: '피오리아 스포츠 콤플렉스', geometry: park(340, 385, 410, 350), indoor: false, temp: [18, 30] },
  { name: '솔트리버 필즈', geometry: park(345, 390, 400, 400), indoor: false, temp: [18, 30] },
  { name: '스코츠데일 스타디움', geometry: park(345, 386, 430, 380), indoor: false, temp: [18, 30] },
  { name: '서프라이즈 스타디움', geometry: park(350, 379, 400, 360), indoor: false, temp: [18, 30] },
]

/** 도미니카 윈터리그 구장(팀 순서). 거리는 위키백과(스페인어·영어)의 값이고, 해발·기온은 유추 */
const quisqueya: EventPark = { name: '에스타디오 키스케야 후안 마리찰', geometry: park(335, 383, 411, 15), indoor: false, temp: [23, 31] }
const DOM_PARKS: EventPark[] = [
  quisqueya,
  { name: '에스타디오 시바오', geometry: park(335, 365, 385, 180), indoor: false, temp: [21, 31] },
  { name: '에스타디오 프란시스코 미첼리', geometry: park(330, 370, 390, 15), indoor: false, temp: [23, 31] },
  { name: '에스타디오 테텔로 바르가스', geometry: park(335, 365, 385, 10), indoor: false, temp: [23, 31] },
  { name: '에스타디오 훌리안 하비에르', geometry: park(330, 355, 385, 110, 8, { line: 330, alley: 350 }), indoor: false, temp: [21, 31] },
  quisqueya,
]

/** 베네수엘라 윈터리그 구장(팀 순서). 좌·중·우 거리는 위키백과·Meridiano의 값이고(자료가 엇갈리면 둘이 같은 쪽),
 *  좌·우중간은 자료가 없어 (폴 + 중앙) / 2 + 8ft로 유추했다. 해발·기온은 유추. 라과이라는 홈경기 대부분을 치르는 우니베르시타리오로 둔다 */
const venPark = (left: number, cf: number, rightLine: number, altitudeM: number): ParkGeometry => {
  const alley = (line: number) => Math.round((line + cf) / 2 + 8)
  return park(left, alley(left), cf, altitudeM, 8, { line: rightLine, alley: alley(rightLine) })
}
const VEN_PARKS: EventPark[] = [
  { name: '에스타디오 루이스 아파리시오', geometry: venPark(325, 365, 325, 10), indoor: false, temp: [25, 34] },
  { name: '에스타디오 안토니오 에레라 구티에레스', geometry: venPark(328, 407, 336, 560), indoor: false, temp: [20, 31] },
  { name: '에스타디오 알폰소 카라스켈', geometry: venPark(325, 400, 325, 10), indoor: false, temp: [24, 31] },
  { name: '에스타디오 모누멘탈 시몬 볼리바르', geometry: venPark(341, 405, 330, 900), indoor: false, temp: [19, 28] },
  { name: '에스타디오 호세 베르나르도 페레스', geometry: venPark(341, 378, 341, 480), indoor: false, temp: [22, 32] },
  { name: '에스타디오 누에바 에스파르타', geometry: venPark(330, 406, 330, 20), indoor: false, temp: [24, 31] },
  { name: '에스타디오 우니베르시타리오', geometry: venPark(347, 385, 347, 900), indoor: false, temp: [19, 28] },
  { name: '에스타디오 호세 페레스 콜메나레스', geometry: venPark(348, 384, 348, 450), indoor: false, temp: [21, 31] },
]

export const FALL_PARKS: Record<LeagueKey, EventPark[]> = { afl: AFL_PARKS, dom: DOM_PARKS, ven: VEN_PARKS }

/** 국가대표 대회 구장. 치수는 공개 자료(공식·위키·Baseball-Reference)의 좌·좌중·중 거리와 담장 높이이고, 없는 값은 같은 계열 구장에서 유추했다(주석 '유추') */
const V = {
  tokyo: { name: '도쿄돔', geometry: park(328, 361, 400, 10, 13), indoor: true, temp: [22, 22] },                       // 100·110·122m, 담장 4m (고담장형)
  osaka: { name: '교세라돔 오사카', geometry: park(328, 381, 400, 5, 14), indoor: true, temp: [22, 22] },               // 100·116·122m, 담장 4.2m (투수 친화형)
  nagoya: { name: '반테린돔 나고야', geometry: park(328, 381, 400, 20, 16), indoor: true, temp: [22, 22] },             // 100·116·122m, 담장 4.8m
  gocheok: { name: '고척스카이돔', geometry: park(325, 371, 401, 30, 12), indoor: true, temp: [22, 22] },               // 99·(113 유추)·122.2m, 담장 3.8m (고담장형)
  taipei: { name: '타이베이돔', geometry: park(335, 370, 400, 10, 13), indoor: true, temp: [22, 22] },                  // 102·(113 유추)·122m, 담장 4m 유추 (고담장형)
  taichung: { name: '타이중 인터콘티넨탈 구장', geometry: park(325, 379, 400, 90), indoor: false, temp: [22, 28] },     // 99.1·115.5·121.9m
  taoyuan: { name: '타오위안 국제야구장', geometry: park(330, 382, 400, 100), indoor: false, temp: [20, 28] },           // 100.6·116.5·121.9m
  tianmu: { name: '톈무 야구장', geometry: park(325, 375, 400, 30), indoor: false, temp: [18, 25] },                    // 99·(114 유추)·122m
  guadalajara: { name: '에스타디오 파나메리카노', geometry: park(330, 375, 410, 1560), indoor: false, temp: [16, 26] }, // 과달라하라(사포판) 해발 약 1,560m, 중앙 410ft 유추 (중앙 확장형)
  tepic: { name: '콜로소 델 파시피코', geometry: park(330, 375, 400, 920), indoor: false, temp: [18, 28] },             // 테픽(나야리트) 해발 약 920m, 치수 유추 (표준형)
  sanjuan: { name: '히람 비손 스타디움', geometry: park(325, 375, 404, 20), indoor: false, temp: [26, 31] },            // 325·375·404ft, 담장 8ft (중앙 확장형)
  houston: { name: '다이킨 파크', geometry: park(315, 362, 409, 15, 19), indoor: true, temp: [22, 22] },                // 개폐식 지붕: 닫힌 것으로 본다
  miami: { name: '론디포 파크', geometry: park(344, 384, 400, 5, 9), indoor: true, temp: [22, 22] },
} satisfies Record<string, EventPark>

/** 대회를 열 수 있는 나라와 그 나라 구장(큰 구장부터). 순서는 인프라 크기: 결선은 개최국 가운데 가장 앞선 나라의 첫 구장에서 치른다 */
export type Host = 'USA' | 'JPN' | 'TPE' | 'KOR' | 'MEX' | 'PUR'
export const HOST_PARKS: Record<Host, EventPark[]> = {
  USA: [V.miami, V.houston],
  JPN: [V.tokyo, V.osaka, V.nagoya],
  TPE: [V.taipei, V.taichung, V.taoyuan, V.tianmu],
  KOR: [V.gocheok],
  MEX: [V.guadalajara, V.tepic],
  PUR: [V.sanjuan],
}
export const HOST_ORDER: Host[] = ['USA', 'JPN', 'TPE', 'KOR', 'MEX', 'PUR']
export const HOST_KO: Record<Host, string> = { USA: '미국', JPN: '일본', TPE: '대만', KOR: '대한민국', MEX: '멕시코', PUR: '푸에르토리코' }
/** 대회별 개최 후보: WBC는 미국이 늘 열고 나머지 두 곳을 고른다. 프리미어12는 미국 없이 세 곳 */
const HOST_POOL: Record<'wbc' | 'premier12', { always: Host[]; pick: Host[] }> = {
  wbc: { always: ['USA'], pick: ['JPN', 'TPE', 'KOR', 'MEX', 'PUR'] },
  premier12: { always: [], pick: ['JPN', 'TPE', 'MEX', 'KOR'] },
}
export const HOSTS_PER_EVENT = 3

/** 그 해 대회의 개최국 세 곳(인프라 큰 순). 시드·대회·연도로 정해진다 */
export function hostsOf(seed: number, kind: 'wbc' | 'premier12', year: number): Host[] {
  const { always, pick } = HOST_POOL[kind], rng = createRng(hashSeed(seed, 'intl-hosts', kind, year))
  const rest = pick.map(h => ({ h, u: rng.next() })).sort((a, b) => a.u - b.u).map(x => x.h)
  return [...always, ...rest].slice(0, HOSTS_PER_EVENT).sort((a, b) => HOST_ORDER.indexOf(a) - HOST_ORDER.indexOf(b))
}
/** 조별 리그 조(0부터)의 구장: 조를 개최국에 돌아가며 나누고, 한 나라가 두 조를 맡으면 그 나라의 다음 구장을 쓴다 */
export function poolPark(hosts: Host[], group: number): EventPark {
  const parks = HOST_PARKS[hosts[group % hosts.length]]
  return parks[Math.floor(group / hosts.length) % parks.length]
}
/** 결선 구장: 개최국 가운데 인프라가 가장 큰 나라의 대표 구장 */
export const finalPark = (hosts: Host[]): EventPark => HOST_PARKS[[...hosts].sort((a, b) => HOST_ORDER.indexOf(a) - HOST_ORDER.indexOf(b))[0]][0]

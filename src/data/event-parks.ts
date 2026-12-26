import type { ParkGeometry } from './parks-geometry'

/**
 * 메이저 밖 대회의 구장: AFL(애리조나 스프링캠프 구장, 실외)과 국가대표 대회(돔과 열대 실외 구장).
 * 치수는 공개된 좌·좌중·중·우중·우 거리로 근사하고(담장 높이 8피트 안팎), 방위는 모르면 45°로 둔다.
 */
export type EventPark = { name: string; geometry: ParkGeometry; indoor: boolean; temp: [number, number] }   // temp: 실외면 그 무렵 기온(°C) 범위

/** 좌우 파울 라인·좌우중간·중앙 거리와 담장 높이로 7점 윤곽을 만든다(좌우 대칭) */
function park(line: number, alley: number, cf: number, altitudeM: number, height = 8): ParkGeometry {
  const mid = Math.round(line + (alley - line) * 0.65), dist = [line, mid, alley, cf, alley, mid, line]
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

/**
 * 국가대표 대회 구장: 조별 리그는 조(A~D)마다 후보 구장이 있고 대회 해마다 돌아가며 쓴다. 그 뒤(2라운드·슈퍼라운드·토너먼트)는 결선 구장.
 */
export const INTL_PARKS: Record<'wbc' | 'premier12', { pools: EventPark[][]; final: EventPark }> = {
  wbc: {
    pools: [[V.sanjuan, V.taichung], [V.houston], [V.tokyo, V.osaka], [V.miami, V.gocheok]],
    final: V.miami,
  },
  premier12: {
    pools: [[V.guadalajara, V.tepic], [V.taipei, V.tianmu], [V.nagoya, V.osaka], [V.taichung, V.taoyuan, V.gocheok]],
    final: V.tokyo,
  },
}

/** 그 해 그 조의 구장(후보를 해마다 돌아가며) */
export const poolPark = (kind: 'wbc' | 'premier12', group: number, year: number): EventPark => {
  const slot = INTL_PARKS[kind].pools[group % INTL_PARKS[kind].pools.length]
  return slot[year % slot.length]
}

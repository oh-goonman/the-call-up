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

const TOKYO_DOME: EventPark = { name: '도쿄돔', geometry: park(328, 361, 400, 10, 13), indoor: true, temp: [22, 22] }
const LOANDEPOT: EventPark = { name: '론디포 파크', geometry: park(344, 384, 400, 5, 9), indoor: true, temp: [22, 22] }   // 개폐식 지붕: 닫힌 것으로 본다

/** 국가대표 대회 구장: 조별 리그는 조마다(A~D), 그 뒤(2라운드·슈퍼라운드·토너먼트)는 결선 구장 */
export const INTL_PARKS: Record<'wbc' | 'premier12', { pools: EventPark[]; final: EventPark }> = {
  wbc: {
    pools: [
      { name: '히람 비손 스타디움', geometry: park(325, 375, 404, 20), indoor: false, temp: [26, 31] },
      { name: '다이킨 파크', geometry: park(315, 362, 409, 15, 19), indoor: true, temp: [22, 22] },
      TOKYO_DOME,
      LOANDEPOT,
    ],
    final: LOANDEPOT,
  },
  premier12: {
    pools: [
      { name: '에스타디오 파나메리카노', geometry: park(325, 375, 410, 1560), indoor: false, temp: [16, 26] },   // 과달라하라: 고지대
      { name: '타이베이 돔', geometry: park(328, 361, 400, 10, 13), indoor: true, temp: [22, 22] },
      { name: '반테린 돔 나고야', geometry: park(328, 380, 400, 20, 16), indoor: true, temp: [22, 22] },
      { name: '타이중 인터컨티넨탈 구장', geometry: park(325, 360, 400, 90), indoor: false, temp: [22, 28] },
    ],
    final: TOKYO_DOME,
  },
}

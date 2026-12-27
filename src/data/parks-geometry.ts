/**
 * 메이저 30개 구장의 담장 윤곽(2025~26 시즌 기준). 거리·높이 모두 피트, 각도는 좌측 파울 라인 0°에서 우측 파울 라인 90°까지.
 * 출처와 병합 방법은 docs/guide/06-경기-시뮬레이션.md의 구장 자료. 구장 이름은 ballparks.ts에 있다.
 * 사이 각도의 값은 선형 보간한다(fenceAt). 거리는 일곱 지점(15° 간격), 높이는 같은 지점에 맞춰 둔 값이다.
 */
export const FENCE_ANGLES = [0, 15, 30, 45, 60, 75, 90] as const
export type WallBounce = 'low' | 'normal' | 'high'
export type ParkGeometry = {
  dist: number[]            // FENCE_ANGLES 각 지점의 담장까지 거리(피트)
  height: number[]          // 같은 지점의 담장 높이(피트)
  altitudeM: number         // 고도(미터, 근사). 공기 밀도에 쓴다
  azimuthDeg: number        // 홈플레이트에서 중견수 방향의 방위(북 0°, 동 90°). 바람 방향 계산용
  azimuthEstimated?: true   // 방위를 찾지 못해 기본값을 둔 구장
  deepest: number           // 가장 깊은 지점의 거리
  highest: number           // 가장 높은 담장의 높이
  wallBounce: WallBounce    // 담장 반발(낮음·보통·높음). 메이저는 조사한 담장 재질·형태로 정했다(근거는 docs/guide/06-경기-시뮬레이션.md의 구장 자료), 마이너 가상 구장은 높은 담장 유형만 높음
}

export const MLB_PARKS: Record<string, ParkGeometry> = {
  MIL: { dist: [343, 368, 374, 400, 379, 353, 345], height: [15, 10, 7, 7, 7, 7, 7], altitudeM: 190, azimuthDeg: 135, deepest: 399, highest: 15, wallBounce: 'normal' },
  LAA: { dist: [330, 363, 377, 397, 365, 352, 330], height: [3, 6, 7, 7, 7, 6, 3], altitudeM: 50, azimuthDeg: 45, deepest: 403, highest: 7, wallBounce: 'normal' },
  STL: { dist: [336, 356, 387, 400, 387, 359, 335], height: [7, 7, 7, 7, 7, 7, 7], altitudeM: 140, azimuthDeg: 45, deepest: 401, highest: 7, wallBounce: 'normal' },
  BAL: { dist: [333, 363, 376, 400, 391, 353, 318], height: [6, 6, 6, 6, 6, 11, 20], altitudeM: 10, azimuthDeg: 22.5, deepest: 408, highest: 20, wallBounce: 'normal' },
  ARI: { dist: [329, 354, 395, 407, 396, 357, 335], height: [8, 7, 13, 24, 13, 7, 8], altitudeM: 330, azimuthDeg: 0, deepest: 411, highest: 24, wallBounce: 'normal' },
  NYM: { dist: [335, 351, 372, 408, 377, 369, 330], height: [8, 8, 8, 8, 8, 9, 10], altitudeM: 5, azimuthDeg: 22.5, deepest: 408, highest: 10, wallBounce: 'normal' },
  PHI: { dist: [329, 344, 383, 401, 381, 342, 330], height: [11, 10, 9, 6, 10, 12, 12], altitudeM: 5, azimuthDeg: 22.5, deepest: 409, highest: 17, wallBounce: 'normal' },
  DET: { dist: [344, 356, 396, 420, 404, 346, 329], height: [8, 7, 7, 7, 7, 8, 9], altitudeM: 180, azimuthDeg: 157.5, deepest: 417, highest: 9, wallBounce: 'normal' },
  COL: { dist: [347, 369, 419, 415, 392, 358, 350], height: [12, 9, 8, 8, 13, 16, 16], altitudeM: 1580, azimuthDeg: 0, deepest: 422, highest: 16, wallBounce: 'normal' },
  HOU: { dist: [315, 320, 366, 409, 381, 342, 326], height: [18, 22, 19, 9, 10, 9, 6], altitudeM: 15, azimuthDeg: 67.5, deepest: 416, highest: 24, wallBounce: 'high' },
  LAD: { dist: [329, 361, 378, 395, 378, 361, 330], height: [4, 7, 8, 8, 8, 6, 3], altitudeM: 150, azimuthDeg: 22.5, deepest: 395, highest: 8, wallBounce: 'normal' },
  BOS: { dist: [310, 322, 360, 389, 375, 356, 301], height: [37, 37, 30, 17, 8, 4, 4], altitudeM: 5, azimuthDeg: 45, deepest: 417, highest: 37, wallBounce: 'high' },
  TEX: { dist: [329, 361, 394, 407, 391, 356, 326], height: [8, 8, 8, 8, 7, 7, 8], altitudeM: 180, azimuthDeg: 67.5, deepest: 411, highest: 10, wallBounce: 'normal' },
  CIN: { dist: [328, 347, 385, 404, 375, 348, 325], height: [11, 11, 10, 8, 8, 9, 12], altitudeM: 150, azimuthDeg: 112.5, deepest: 404, highest: 12, wallBounce: 'normal' },
  KC: { dist: [330, 356, 390, 410, 390, 356, 330], height: [8, 9, 9, 8, 9, 9, 10], altitudeM: 270, azimuthDeg: 45, deepest: 410, highest: 10, wallBounce: 'normal' },
  MIA: { dist: [344, 364, 385, 407, 392, 356, 335], height: [11, 11, 10, 8, 8, 9, 11], altitudeM: 2, azimuthDeg: 112.5, deepest: 403, highest: 11, wallBounce: 'normal' },
  WSH: { dist: [336, 367, 380, 402, 370, 366, 335], height: [9, 8, 8, 7, 12, 15, 16], altitudeM: 5, azimuthDeg: 22.5, deepest: 407, highest: 16, wallBounce: 'normal' },
  SF: { dist: [339, 350, 381, 391, 406, 359, 309], height: [8, 8, 8, 9, 8, 13, 24], altitudeM: 3, azimuthDeg: 112.5, deepest: 413, highest: 24, wallBounce: 'high' },
  SD: { dist: [335, 352, 388, 396, 395, 359, 322], height: [4, 5, 6, 7, 7, 8, 10], altitudeM: 10, azimuthDeg: 0, deepest: 399, highest: 10, wallBounce: 'normal' },
  PIT: { dist: [325, 371, 400, 399, 383, 351, 320], height: [5, 5, 7, 10, 10, 14, 22], altitudeM: 225, azimuthDeg: 112.5, deepest: 409, highest: 22, wallBounce: 'normal' },
  CLE: { dist: [325, 354, 377, 405, 378, 358, 325], height: [20, 20, 16, 8, 8, 9, 12], altitudeM: 200, azimuthDeg: 0, deepest: 409, highest: 20, wallBounce: 'normal' },
  CWS: { dist: [329, 351, 383, 400, 385, 352, 335], height: [7, 7, 7, 7, 7, 7, 7], altitudeM: 180, azimuthDeg: 112.5, deepest: 402, highest: 7, wallBounce: 'normal' },
  TOR: { dist: [328, 360, 396, 400, 395, 359, 328], height: [14, 11, 9, 8, 10, 11, 12], altitudeM: 80, azimuthDeg: 337.5, deepest: 400, highest: 14, wallBounce: 'normal' },
  ATH: { dist: [330, 363, 378, 402, 375, 357, 324], height: [8, 8, 8, 8, 6, 8, 13], altitudeM: 5, azimuthDeg: 45, azimuthEstimated: true, deepest: 403, highest: 13, wallBounce: 'normal' },
  SEA: { dist: [331, 352, 386, 401, 385, 351, 327], height: [8, 8, 8, 8, 8, 8, 8], altitudeM: 5, azimuthDeg: 45, deepest: 405, highest: 8, wallBounce: 'normal' },
  MIN: { dist: [339, 358, 388, 404, 377, 340, 328], height: [8, 8, 8, 8, 18, 22, 20], altitudeM: 250, azimuthDeg: 90, deepest: 410, highest: 23, wallBounce: 'normal' },
  TB: { dist: [314, 346, 390, 404, 381, 339, 321], height: [5, 9, 10, 9, 10, 10, 9], altitudeM: 15, azimuthDeg: 45, deepest: 415, highest: 11, wallBounce: 'normal' },
  ATL: { dist: [335, 374, 386, 400, 383, 352, 325], height: [5, 7, 8, 8, 13, 15, 15], altitudeM: 320, azimuthDeg: 157.5, deepest: 402, highest: 15, wallBounce: 'normal' },
  CHC: { dist: [355, 352, 364, 397, 392, 354, 353], height: [11, 11, 11, 11, 11, 11, 11], altitudeM: 180, azimuthDeg: 45, deepest: 401, highest: 11, wallBounce: 'low' },
  NYY: { dist: [318, 357, 395, 408, 375, 334, 314], height: [8, 8, 8, 8, 8, 8, 8], altitudeM: 10, azimuthDeg: 67.5, deepest: 409, highest: 9, wallBounce: 'normal' },
}

/** 각도(0~90)에서의 담장 거리·높이(선형 보간) */
export function fenceAt(g: ParkGeometry, angle: number): { dist: number; height: number } {
  const a = Math.min(90, Math.max(0, angle)), i = Math.min(FENCE_ANGLES.length - 2, Math.floor(a / 15)), t = (a - FENCE_ANGLES[i]) / 15
  return { dist: g.dist[i] + (g.dist[i + 1] - g.dist[i]) * t, height: g.height[i] + (g.height[i + 1] - g.height[i]) * t }
}

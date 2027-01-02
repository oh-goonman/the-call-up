import type { Flight } from './flight'

/** 타구 속도(mph), 발사각(도, 위가 +), 좌우각(도, 좌측 파울 라인 0° … 우측 파울 라인 90°, 구장 담장 각도와 같은 기준) */
export type Ball = { ev: number; la: number; sa: number; dist?: number; ev0?: number; range0?: number; flight0?: Flight; drift?: number }   // drift: 옆바람에 밀린 거리(피트, +면 우익 쪽). sa는 밀린 뒤의 좌우각   // ev0·range0: 경기 안에서만 쓰는 값(환경 가감 전의 타구 속도와 그 비거리). 기록하지 않는다   // dist: 실제 날씨·구장에서의 비거리(피트, 공중에 뜬 타구만)

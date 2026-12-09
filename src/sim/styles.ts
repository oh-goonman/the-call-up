import type { BatRating, BattedBallDist, BatterStyles, PitchRating, PitcherStyles } from './types'

// ratingDelta만 덧셈(능력치 점수), 나머지는 결과 확률·투구 수에 곱하는 배수
export type PaMods = Partial<{
  k: number; bb: number; inPlay: number; hard: number; weak: number; hr: number; hit: number
  pitches: number; dp: number; advance: number; sacFly: number; steal: number; tactic: number; ratingDelta: number
}>

export type StyleEffect = {
  nameKo: string
  originalKo: string
  ratings?: Partial<Record<BatRating | PitchRating, number>>
  dist?: Partial<BattedBallDist>
  pa?: PaMods
  clutch?: PaMods
}

export const BASE_DIST: BattedBallDist = { GB: 0.43, LD: 0.21, FB: 0.27, PU: 0.09, pull: 0.4 }

type Table<S> = { [K in keyof S]: Record<S[K] & string, StyleEffect> }

export const BATTER_STYLES: Table<BatterStyles> = {
  s1: {
    power: { nameKo: '장타형', originalKo: '장타·배럴 생산형', ratings: { power: 8, contact: -8 },
      dist: { GB: 0.37, LD: 0.2, FB: 0.33, PU: 0.1, pull: 0.48 } },
    contact: { nameKo: '컨택형', originalKo: '컨택·스프레이 히터형', ratings: { contact: 8, power: -8 },
      dist: { GB: 0.45, LD: 0.24, FB: 0.24, PU: 0.07, pull: 0.32 } },
    eye: { nameKo: '선구안형', originalKo: '선구안·커트 특화형', ratings: { eye: 8, power: -4, speed: -4 },
      pa: { bb: 1.15, k: 0.95, pitches: 1.1 } },
    gap: { nameKo: '갭히터', originalKo: '라인드라이브·갭 히터형', ratings: { eye: -8, power: -8, contact: 8, speed: 8 },
      dist: { GB: 0.41, LD: 0.25, FB: 0.27, PU: 0.07, pull: 0.38 }, pa: { hr: 0.95 } },
  },
  s2: {
    firstPitch: { nameKo: '초구공략', originalKo: '적극적 초구 공략형', pa: { bb: 0.9, k: 0.9, pitches: 0.9 } },
    grind: { nameKo: '끈질김', originalKo: '투수 괴롭히기·투구수 유도형', pa: { pitches: 1.15, k: 1.05, bb: 1.1 } },
    speed: { nameKo: '기동력', originalKo: '기동력·작전 연계형', pa: { steal: 1.15, tactic: 1.1, advance: 1.1, dp: 0.9, hard: 0.95 } },
    guess: { nameKo: '노림수', originalKo: '노림수·존 설정형' },
  },
  s3: {
    clutch: { nameKo: '해결사', originalKo: '한 방 해결사형', clutch: { hr: 1.1, hard: 1.1, k: 1.1 } },
    teamBatting: { nameKo: '팀배팅', originalKo: '팀 배팅·진루타형', clutch: { advance: 1.1, sacFly: 1.1, dp: 0.9, hr: 0.9 } },
    oppo: { nameKo: '밀어치기', originalKo: '밀어치기·컨택 집중형', clutch: { k: 0.9, hit: 1.05, hr: 0.9 } },
    calm: { nameKo: '침착형', originalKo: '침착한 볼넷 유도형', clutch: { bb: 1.1, k: 0.9, hard: 0.95 } },
  },
}

export const PITCHER_STYLES: Table<PitcherStyles> = {
  s1: {
    power: { nameKo: '파워피처', originalKo: '강속구 압도형', ratings: { velocity: 8, stuff: 4, control: -8, movement: -4 },
      dist: { GB: 0.37, LD: 0.21, FB: 0.32, PU: 0.1, pull: 0.4 } },
    command: { nameKo: '제구파', originalKo: '무브먼트·제구형', ratings: { control: 8, movement: 8, velocity: -8, stamina: -8 } },
    funky: { nameKo: '변칙파', originalKo: '변칙·타이밍 뺏기형', ratings: { movement: 4, velocity: -4 }, pa: { weak: 1.2 } },
    groundball: { nameKo: '땅볼형', originalKo: '땅볼 유도형', ratings: { movement: 8, stuff: -4, velocity: -4 },
      dist: { GB: 0.51, LD: 0.2, FB: 0.22, PU: 0.07, pull: 0.4 }, pa: { hr: 0.9, weak: 1.1 } },
    flyball: { nameKo: '뜬공형', originalKo: '뜬공 유도형', ratings: {},
      dist: { GB: 0.35, LD: 0.2, FB: 0.33, PU: 0.12, pull: 0.4 }, pa: { hit: 0.95, hr: 1.1 } },
  },
  s2: {
    aggressive: { nameKo: '공격형', originalKo: '공격적 초구 스트라이크형', pa: { bb: 0.9, pitches: 0.9, hit: 1.05 } },
    cat: { nameKo: '수싸움', originalKo: '유인구·수싸움형', pa: { k: 1.1, bb: 1.1, pitches: 1.1 } },
    contact: { nameKo: '맞춰잡기', originalKo: '맞춰잡기·투구수 절약형', pa: { k: 0.9, pitches: 0.9 } },
    maxEffort: { nameKo: '전력투구', originalKo: '전력투구·단기전형', pa: { ratingDelta: 3, pitches: 1.15 } },
  },
  s3: {
    strikeout: { nameKo: '정면승부', originalKo: '탈삼진 정면승부형', clutch: { k: 1.1, hr: 1.1 } },
    doublePlay: { nameKo: '병살유도', originalKo: '병살 유도·땅볼 집중형', clutch: { dp: 1.15, k: 0.95 } },
    mind: { nameKo: '심리전', originalKo: '템포 조절·심리전형', clutch: { ratingDelta: -4, pitches: 1.1 } },
    calculated: { nameKo: '계산형', originalKo: '최소 실점·계산적 승부형', clutch: { bb: 1.1, hr: 0.9, hard: 0.95 } },
  },
}

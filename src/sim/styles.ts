import type { BatRating, BattedBallDist, BatterStyles, PitchRating, PitcherStyles } from './types'

// ratingDelta만 덧셈(능력치 점수), 나머지는 결과 확률·투구 수에 곱하는 배수
export type PaMods = Partial<{
  k: number; bb: number; inPlay: number; hard: number; weak: number; hr: number; hit: number; xbh: number   // xbh: 안타 가운데 장타(2·3루타) 비율 배수
  pitches: number; dp: number; advance: number; sacFly: number; steal: number; tactic: number; ratingDelta: number
}>

export type StyleEffect = {
  nameKo: string
  originalKo: string
  descKo: string   // 선택 목록에 보여 주는 설명
  ratings?: Partial<Record<BatRating | PitchRating, number>>
  dist?: Partial<BattedBallDist>
  pa?: PaMods
  clutch?: PaMods
  injury?: number   // 부상 확률 배수
  legacy?: true     // 예전 저장의 선수만 가진 스타일. 효과는 남기고 새로 고르거나 만들지 않는다
}

export const BASE_DIST: BattedBallDist = { GB: 0.43, LD: 0.21, FB: 0.27, PU: 0.09, pull: 0.4 }

/** 고를 수 있는 스타일 */
export const choices = <K extends string>(table: Record<K, StyleEffect>): K[] => (Object.keys(table) as K[]).filter(k => !table[k].legacy)

type Table<S> = { [K in keyof S]-?: Record<NonNullable<S[K]> & string, StyleEffect> }

export const BATTER_STYLES: Table<BatterStyles> = {
  s1: {
    power: { nameKo: '장타형', descKo: '큰 스윙으로 담장을 노리는 타자', originalKo: '홈런↑ · 삼진↑ · 타율↓', ratings: { power: 9, contact: -9 },
      dist: { GB: 0.37, LD: 0.2, FB: 0.33, PU: 0.1, pull: 0.48 }, pa: { k: 1.15, hr: 1.08, hard: 1.08, hit: 0.97 } },
    contact: { nameKo: '컨택형', descKo: '공을 정확히 맞혀 사방으로 보내는 타자', originalKo: '삼진↓↓ · 타율↑ · 장타↓', ratings: { contact: 5, power: -5 },
      dist: { GB: 0.47, LD: 0.25, FB: 0.22, PU: 0.06, pull: 0.32 }, pa: { k: 0.75, bb: 0.9, hard: 0.95 } },
    eye: { nameKo: '선구안형', descKo: '공을 끝까지 보고 고르는 타자', originalKo: '볼넷↑↑ · 삼진↓ · 타율↓', ratings: { eye: 8, power: -4, contact: -4 },
      pa: { bb: 1.6, k: 0.95, hit: 0.98 } },
    gap: { nameKo: '갭히터', descKo: '낮고 빠른 타구로 외야 사이를 가르는 타자', originalKo: '2루타↑ · 라인드라이브↑ · 홈런↓',
      dist: { GB: 0.43, LD: 0.24, FB: 0.27, PU: 0.06, pull: 0.38 }, pa: { k: 0.95, bb: 0.9, hr: 0.9, xbh: 1.05 } },
    slugEye: { nameKo: '거포 선구안', descKo: '좋은 공만 골라 크게 치는 타자. 홈런·볼넷·삼진이 모두 많다', originalKo: '홈런↑ · 볼넷↑ · 삼진↑↑ · 타율↓',
      dist: { GB: 0.36, LD: 0.2, FB: 0.34, PU: 0.1, pull: 0.45 }, pa: { k: 1.18, bb: 1.5, hr: 1.12, hit: 0.96 } },
    allround: { nameKo: '올라운더', descKo: '뚜렷한 약점 없이 고르게 치는 타자', originalKo: '조금씩 고르게↑ · 평균적인 타구 분포', pa: { hit: 1.02, hard: 1.02 } },
    hardGb: { nameKo: '강한 땅볼', descKo: '낮고 강한 타구로 내야를 뚫는 타자. 타율은 높고 홈런은 적다', originalKo: '땅볼↑ · 강한 타구↑ · 삼진↓ · 홈런↓',
      dist: { GB: 0.55, LD: 0.23, FB: 0.17, PU: 0.05, pull: 0.4 }, pa: { k: 0.9, hard: 1.1, hit: 1.04, hr: 0.8 } },
    pullAir: { nameKo: '당겨치는 뜬공', descKo: '짧게 당겨 띄워 담장을 넘기는 타자. 힘에 비해 홈런이 많다', originalKo: '당겨친 뜬공↑ · 홈런↑ · 타율↓',
      dist: { GB: 0.36, LD: 0.2, FB: 0.34, PU: 0.1, pull: 0.56 }, pa: { k: 0.95, hit: 0.95 } },
    glove: { legacy: true, nameKo: '수비요정', descKo: '타격보다 철벽 수비로 팀을 지킵니다', originalKo: '수비·어깨 특화형', ratings: { fielding: 3, arm: 1, power: -2, contact: -1, eye: -1 },
      dist: { GB: 0.45, LD: 0.22, FB: 0.25, PU: 0.08, pull: 0.35 }, pa: { hard: 0.97 } },
    speedster: { legacy: true, nameKo: '교타준족형', descKo: '공을 굴려 빠른 발로 내야를 흔듭니다', originalKo: '컨택·주력형', ratings: { contact: 3, speed: 5, power: -4, arm: -2, eye: -2 },
      dist: { GB: 0.5, LD: 0.22, FB: 0.21, PU: 0.07, pull: 0.28 } },
  },
  s2: {
    firstPitch: { nameKo: '초구공략', descKo: '초구부터 과감하게 휘두릅니다', originalKo: '적극적 초구 공략형', pa: { bb: 0.9, k: 0.9, pitches: 0.9 } },
    grind: { nameKo: '끈질김', descKo: '파울로 버티며 투수를 괴롭힙니다', originalKo: '투수 괴롭히기·투구수 유도형', pa: { pitches: 1.15, k: 1.05, bb: 1.1 } },
    speed: { nameKo: '작전수행', descKo: '벤치의 작전을 잘 해냅니다', originalKo: '작전 연계형', pa: { tactic: 1.1, dp: 0.9, hard: 0.95 } },
    guess: { nameKo: '노림수', descKo: '원하는 공을 정해 두고 기다립니다', originalKo: '노림수·존 설정형' },
    onBase: { nameKo: '출루지향', descKo: '큰 것보다 살아 나가는 데 집중합니다', originalKo: '출루↑ · 장타↓', pa: { bb: 1.1, hit: 1.01, hr: 0.9 } },
    freeSwing: { nameKo: '적극 스윙', descKo: '존을 벗어난 공에도 과감하게 배트를 냅니다', originalKo: '볼넷↓↓ · 삼진↑ · 강한 타구↑', pa: { bb: 0.7, k: 1.15, hard: 1.1, hr: 1.08 } },
  },
  s3: {
    clutch: { nameKo: '해결사', descKo: '승부처에서 한 방을 노립니다', originalKo: '한 방 해결사형', clutch: { hr: 1.1, hard: 1.1, k: 1.1 } },
    teamBatting: { nameKo: '팀배팅', descKo: '승부처에서 팀에 필요한 타격을 합니다', originalKo: '팀 배팅·진루타형', clutch: { advance: 1.1, sacFly: 1.1, dp: 0.9, hr: 0.9 } },
    oppo: { nameKo: '밀어치기', descKo: '승부처에서 욕심 없이 맞히는 데 집중합니다', originalKo: '밀어치기·컨택 집중형', clutch: { k: 0.9, hit: 1.05, hr: 0.9 } },
    calm: { nameKo: '침착형', descKo: '승부처에서도 서두르지 않습니다', originalKo: '침착한 볼넷 유도형', clutch: { bb: 1.1, k: 0.9, hard: 0.95 } },
  },
  s5: {
    runner: { nameKo: '준족형', descKo: '빠른 발로 도루와 추가 진루를 노립니다', originalKo: '주력↑ · 수비·어깨↓', ratings: { speed: 8, fielding: -4, arm: -4 }, pa: { steal: 1.3 } },
    defender: { nameKo: '수비형', descKo: '어려운 타구를 한 번 더 걷어냅니다', originalKo: '수비·어깨↑ · 주력↓', ratings: { fielding: 6, arm: 2, speed: -8 } },
    cannon: { nameKo: '강견형', descKo: '강한 어깨로 상대의 추가 베이스를 막습니다', originalKo: '어깨↑ · 주력·수비↓', ratings: { arm: 8, speed: -4, fielding: -4 } },
    gamble: { legacy: true, nameKo: '도박형', descKo: '몸을 던지는 수비와 과감한 주루를 즐깁니다', originalKo: '호수비와 과감한 주루 · 실패하면 크게 잃음', pa: { steal: 1.3 } },
    steady: { legacy: true, nameKo: '안정형', descKo: '무리하지 않고 확실하게 처리합니다', originalKo: '장타를 덜 내주고 확실할 때만 뜀', pa: { steal: 0.7 } },
    balanced: { nameKo: '밸런스형', descKo: '상황에 맞춰 수비하고 뜁니다', originalKo: '보정 없음' },
    smart: { legacy: true, nameKo: '지능형', descKo: '주루 센스와 수비 위치 선정이 뛰어납니다', originalKo: '수비 위치 선정↑ · 추가 진루↑ · 가끔 주루사', pa: { steal: 1.05 } },
  },
}

export const PITCHER_STYLES: Table<PitcherStyles> = {
  s1: {
    power: { nameKo: '파워피처', descKo: '강속구로 타자를 힘으로 누릅니다', originalKo: '빗맞은 뜬공·팝업↑ · 안타↓ · 볼넷은 보통', ratings: { velocity: 10, stuff: 6, control: -14, movement: -8 }, pa: { bb: 0.8, hit: 0.95, weak: 1.05 },
      dist: { GB: 0.37, LD: 0.21, FB: 0.32, PU: 0.1, pull: 0.4 } },
    command: { nameKo: '제구파', descKo: '스트라이크를 마음대로 넣고 원하는 곳에 꽂는 투수', originalKo: '볼넷↓↓ · 삼진↓ · 맞혀 잡기', ratings: { control: 8, command: 8, movement: 8, velocity: -12, stuff: -4 }, pa: { k: 0.88, bb: 0.85 } },
    funky: { nameKo: '변칙파', descKo: '낯선 폼과 타이밍으로 타자를 흔듭니다', originalKo: '처음 보는 타자에게 강함 · 타순이 돌면 줄어듦', ratings: { movement: 6, velocity: -6 }, pa: { bb: 1.05 } },   // 낯섦(familiarity.ts의 드문 유형)이 타순이 돌기 전까지 더해진다
    groundball: { nameKo: '땅볼형', descKo: '낮게 던져 땅볼을 끌어냅니다', originalKo: '땅볼↑↑ · 홈런↓ · 삼진↓', ratings: { movement: 10, command: 4, stuff: -6, velocity: -5 },
      dist: { GB: 0.51, LD: 0.2, FB: 0.22, PU: 0.07, pull: 0.4 }, pa: { k: 0.93, bb: 1.05, hr: 0.88 } },
    flyball: { nameKo: '뜬공형', descKo: '높은 공으로 뜬공을 끌어냅니다', originalKo: '뜬공·팝업↑ · 안타↓ · 홈런↑', ratings: { velocity: 4, stuff: 2, movement: -6 },
      dist: { GB: 0.35, LD: 0.2, FB: 0.33, PU: 0.12, pull: 0.4 }, pa: { k: 1.03, bb: 1.05, hit: 0.93, hr: 1.1 } },
    eater: { nameKo: '이닝이터', descKo: '지치지 않는 체력으로 긴 이닝을 책임집니다', originalKo: '체력↑ · 맞혀 잡기 · 구위·구속↓ · 부상↓', ratings: { stamina: 14, control: 4, command: 4, stuff: -5, velocity: -5 },
      pa: { k: 0.96, bb: 0.9, hit: 0.96 }, injury: 0.85 },
    doctorK: { nameKo: '닥터K', descKo: '방망이에 공을 맞히지 못하게 만듭니다', originalKo: '삼진↑↑ · 볼넷↑ · 변화구 헛스윙', ratings: { stuff: 8, velocity: 2, control: -14, command: -4 },
      dist: { GB: 0.4, LD: 0.2, FB: 0.29, PU: 0.11, pull: 0.4 }, pa: { k: 1.2, bb: 1.1, hit: 1.06 } },
  },
  s2: {
    aggressive: { nameKo: '공격형', descKo: '초구부터 스트라이크를 던집니다', originalKo: '공격적 초구 스트라이크형', pa: { bb: 0.9, pitches: 0.9, hit: 1.05 } },
    cat: { nameKo: '수싸움', descKo: '유인구와 볼 배합으로 타자와 겨룹니다', originalKo: '유인구·수싸움형', pa: { k: 1.1, bb: 1.1, pitches: 1.1 } },
    contact: { nameKo: '맞춰잡기', descKo: '치게 해서 빨리 잡아냅니다', originalKo: '맞춰잡기·투구수 절약형', pa: { k: 0.9, pitches: 0.9 } },
    maxEffort: { nameKo: '전력투구', descKo: '공 하나하나에 힘을 다합니다', originalKo: '전력투구·단기전형', pa: { ratingDelta: 3, pitches: 1.15 } },
    tempo: { nameKo: '완급조절', descKo: '힘을 뺐다 주었다 하며 타자의 타이밍을 뺏습니다', originalKo: '빗맞은 타구↑ · 강타구↑ · 투구수↓', pa: { weak: 1.1, hard: 1.05, pitches: 0.95 } },
  },
  s3: {
    strikeout: { nameKo: '정면승부', descKo: '위기에서도 피하지 않고 삼진을 노립니다', originalKo: '탈삼진 정면승부형', clutch: { k: 1.1, hr: 1.1 } },
    doublePlay: { nameKo: '병살유도', descKo: '위기에서 땅볼로 병살을 노립니다', originalKo: '병살 유도·땅볼 집중형', clutch: { dp: 1.15, k: 0.95 } },
    mind: { nameKo: '심리전', descKo: '템포를 바꿔 가며 타자의 마음을 흔듭니다', originalKo: '템포 조절·심리전형', clutch: { ratingDelta: -4, pitches: 1.1 } },
    calculated: { nameKo: '계산형', descKo: '실점을 줄이는 길을 따져 가며 던집니다', originalKo: '최소 실점·계산적 승부형', clutch: { bb: 1.1, hr: 0.9, hard: 0.95 } },
  },
  s5: {
    fastball: { nameKo: '패스트볼 계열', descKo: '직구와 그 변형을 주무기로 삼습니다', originalKo: '패스트볼류가 주무기 · 직구 비중↑' },
    breaking: { nameKo: '브레이킹볼 계열', descKo: '슬라이더·커브 같은 휘는 공을 주무기로 삼습니다', originalKo: '브레이킹볼이 주무기 · 결정구로 삼진↑ · 부상↑' },
    offspeed: { nameKo: '오프스피드 계열', descKo: '체인지업 같은 느린 공을 주무기로 삼습니다', originalKo: '오프스피드가 주무기 · 땅볼·빗맞은 타구↑ · 반대 손 타자에 강함' },
    arsenal: { nameKo: '팔색조', descKo: '많은 구종을 고르게 던져 타자가 노릴 공을 좁히지 못하게 합니다', originalKo: '구종 5~7개 · 고른 사용 · 타순이 돌아도 강함' },
  },
}

/** 5축 타자의 수비·주루 수치. balanced는 여기 없다(보정 없음) */
export const DEFENSE_RUN: Partial<Record<NonNullable<BatterStyles['s5']>, {
  catch: number; catchPerFielding: number   // 안타를 아웃으로
  stretch: number                           // 못 잡은 1·2루타가 한 베이스 더
  cut: number                               // 2·3루타를 한 베이스 덜
  drop: number                              // 아웃이 1루타로
  extraBase: number                         // 추가 진루 확률 가감
  thrownOut: number; outPerSpeed: number; minOut: number   // 주루사
}>> = {
  runner: { catch: 0, catchPerFielding: 0, stretch: 0, cut: 0, drop: 0, extraBase: 0.1, thrownOut: 0.037, outPerSpeed: 0.0016, minOut: 0.005 },
  defender: { catch: 0.015, catchPerFielding: 0.00025, stretch: 0.05, cut: 0, drop: 0, extraBase: 0, thrownOut: 0, outPerSpeed: 0, minOut: 0 },
  cannon: { catch: 0, catchPerFielding: 0, stretch: 0, cut: 0.2, drop: 0.008, extraBase: 0, thrownOut: 0, outPerSpeed: 0, minOut: 0 },
  gamble: { catch: 0.03, catchPerFielding: 0.0005, stretch: 0.1, cut: 0, drop: 0, extraBase: 0.1, thrownOut: 0.037, outPerSpeed: 0.0016, minOut: 0.005 },
  steady: { catch: 0, catchPerFielding: 0, stretch: 0, cut: 0.2, drop: 0.002, extraBase: -0.03, thrownOut: 0, outPerSpeed: 0, minOut: 0 },
  smart: { catch: 0.015, catchPerFielding: 0, stretch: 0, cut: 0, drop: 0, extraBase: 0.05, thrownOut: 0.02, outPerSpeed: 0.0016, minOut: 0.005 },
}

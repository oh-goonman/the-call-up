/**
 * 플레이스타일을 물리의 원인으로 옮기는 표(3단계). 옛 배수(styles.ts의 pa)는 쓰지 않는다.
 * 스타일의 능력치 가감은 선수 능력치에, 타구 성향(dist: 어택 앵글·당겨치기·투수의 높낮이)은 선수의 dist에 이미 들어 있어 여기 없다.
 * 승부처 스타일(s3)은 CLUTCH_BAT·CLUTCH_PITCH에 있고 승부처 타석에만 더한다.
 */
import type { Player } from '../types'

/**
 * bat 배트 속도 가감(mph), see·timing·place 눈·타이밍·배트 위치 오차 배수, widen 휘두르는 존을 넓히는 폭(cm),
 * first 초구 스윙 배수, pull 당겨치는 각의 가감(도, −면 밀어친다), twoBat·twoPlace 2스트라이크에서의 배트 속도 가감과 위치 오차 배수
 */
export type BatCause = { bat: number; see: number; timing: number; place: number; widen: number; pull: number; first: number; twoBat: number; twoPlace: number }
/** zone 존을 노리는 몫 가감, mph 구속 가감, heart 존을 노릴 때 한가운데를 노리는 몫 가감, low 목표를 낮추는 높이(cm), sink 땅볼 구종(투심·커브·스플리터·포크)을 던지는 비중 배수, hide 타자가 구종을 알아보는 몫에서 빼는 값, break 회전 움직임 배수, tempo 타자의 타이밍 오차 배수 */
export type PitchCause = { zone: number; mph: number; heart: number; low: number; sink: number; hide: number; break: number; tempo: number }

const BAT: BatCause = { bat: 0, see: 1, timing: 1, place: 1, widen: 0, pull: 0, first: 1, twoBat: 0, twoPlace: 1 }
const PITCH: PitchCause = { zone: 0, mph: 0, heart: 0, low: 0, sink: 1, hide: 0, break: 1, tempo: 1 }
export const STYLE_NONE = { bat: BAT, pitch: PITCH }

export const BAT_CAUSES: Record<string, Partial<BatCause>> = {
  power: { bat: 0.5, timing: 1.15 },                // 크게 휘두른다: 빠르지만 타이밍이 어렵다
  contact: { bat: -0.6, timing: 0.85, place: 0.9 }, // 짧은 스윙
  eye: { see: 0.92, widen: -1 },                    // 잘 보고 좁게 고른다
  gap: { place: 0.95 },
  slugEye: { see: 0.92, timing: 1.15, widen: -1 },
  allround: { timing: 0.97, place: 0.97 },
  glove: { bat: -0.7 },
  firstPitch: { first: 1.35 },
  grind: { twoBat: -1.5, twoPlace: 0.85 },          // 2스트라이크에서 짧게 잡고 걷어 낸다
  speed: { bat: -0.5 },
  onBase: { bat: -0.4, see: 0.9, widen: -1 },
  freeSwing: { bat: 1, widen: 4 },
}
export const PITCH_CAUSES: Record<string, Partial<PitchCause>> = {
  doctorK: { zone: -0.05, break: 1.05 },            // 존 밖으로 꺾어 헛치게 한다
  aggressive: { zone: 0.06 },
  cat: { zone: -0.05, hide: 0.02 },                 // 배합으로 구종을 감춘다
  contact: { zone: 0.05 },
  tempo: { tempo: 1.08 },
  groundball: { sink: 2.5, low: 2 },                // 낮게, 땅볼 구종으로
  funky: { zone: -0.04 },                           // 낯선 폼: 존에 덜 들어간다
  flyball: { sink: 0.4, low: -6 },                  // 높게, 땅볼 구종을 덜 던진다
  power: { sink: 0.4, low: -6 },                    // 높은 강속구
}
/** 승부처에서만 더하는 원인 */
export const CLUTCH_BAT: Record<string, Partial<BatCause>> = {
  clutch: { bat: 0.6, timing: 1.05 },                // 해결사: 큰 스윙
  teamBatting: { bat: -0.5, timing: 0.96 },         // 팀배팅: 짧게 맞힌다(진루타·희생플라이·병살은 game.ts가 맡는다)
  oppo: { bat: -1, timing: 0.9, pull: -8 },         // 밀어치기: 맞히는 데 집중해 반대쪽으로
  calm: { see: 0.75, timing: 0.93, widen: -2, bat: -0.5 },   // 침착형: 서두르지 않고 골라 친다
}
export const CLUTCH_PITCH: Record<string, Partial<PitchCause>> = {
  strikeout: { zone: 0.05, heart: 0.25, mph: 0.3 },   // 정면승부: 존 한가운데로 힘 있게
  doublePlay: { low: 5, zone: 0.04, sink: 2.5 },       // 병살유도: 낮게, 땅볼 구종으로(병살 확률은 game.ts가 맡는다)
  mind: { tempo: 1.07, hide: 0.02 },                  // 심리전: 템포를 바꿔 타이밍을 흔들고 구종을 감춘다
  calculated: { heart: -0.18, low: 3, sink: 1.7 },    // 계산형: 한가운데를 피하고 낮게, 큰 것을 막는 구종으로
}
/** 노림수: 노린 유형의 투수면 타이밍이 맞고 아니면 어긋난다 */
const GUESS = { hit: 0.85, miss: 1.08 }

export function batCause(batter: Pick<Player, 'batStyles'>, pitcher: Pick<Player, 'pitchStyles'>, guessTarget: string | null, clutch = false): BatCause {
  const s = batter.batStyles, out = { ...BAT }
  for (const c of [BAT_CAUSES[s.s1], BAT_CAUSES[s.s2], clutch ? CLUTCH_BAT[s.s3] : undefined]) {
    if (!c) continue
    out.bat += c.bat ?? 0; out.widen += c.widen ?? 0; out.pull += c.pull ?? 0; out.twoBat += c.twoBat ?? 0
    out.see *= c.see ?? 1; out.timing *= c.timing ?? 1; out.place *= c.place ?? 1; out.first *= c.first ?? 1; out.twoPlace *= c.twoPlace ?? 1
  }
  if (s.s2 === 'guess' && guessTarget) out.timing *= guessTarget === pitcher.pitchStyles?.s1 ? GUESS.hit : GUESS.miss
  return out
}
export function pitchCause(pitcher: Pick<Player, 'pitchStyles'>, clutch = false): PitchCause {
  const s = pitcher.pitchStyles, out = { ...PITCH }
  for (const c of [s && PITCH_CAUSES[s.s1], s && PITCH_CAUSES[s.s2], s && clutch ? CLUTCH_PITCH[s.s3] : undefined]) {
    if (!c) continue
    out.zone += c.zone ?? 0; out.mph += c.mph ?? 0; out.heart += c.heart ?? 0; out.low += c.low ?? 0; out.sink *= c.sink ?? 1; out.hide += c.hide ?? 0; out.break *= c.break ?? 1; out.tempo *= c.tempo ?? 1
  }
  return out
}

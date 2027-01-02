/**
 * 투구 궤적(물리 엔진 2단계. 아직 경기에는 쓰지 않는다). 릴리스 지점에서 홈플레이트 가운데 면까지를 가속이 일정한 운동으로 한 번에 계산한다.
 * 좌표는 포수가 보는 방향: x는 오른쪽(+, 우타자 바깥쪽), y는 홈플레이트 뒤 꼭짓점에서 마운드 쪽, z는 땅에서 위. 거리는 m, 도착점은 cm.
 */
import { clamp } from '../../util'
import { normal, type Rng } from '../rng'
import { armCm } from '../body'
import { ARM, armSlotOf, type ArmSlot } from '../arm-slot'
import { mphOf } from '../pitch'
import { PITCH_INFO, repertoireOf, type PitchType } from '../repertoire'
import type { Player } from '../types'

export const PLATE_Y = 0.216          // 판정 면: 홈플레이트 가운데(8.5인치)
const RUBBER_Y = 18.44, G = 9.81, MPH = 0.44704, INCH = 0.0254
const DRAG = 0.0061                   // 진행 방향 감속 = DRAG × 속도²

/** 스리쿼터 우투수의 구종별 회전 움직임(인치): [팔 쪽(+)·글러브 쪽(−), 위(+)·아래(−)]. 포심 +16·커브 −10인치(2024 MLB 평균)를 기준으로 한 근사값 */
export const BREAK: Record<PitchType, [number, number]> = {
  four: [7.5, 16], two: [15, 8], cutter: [-2.5, 8], slider: [-4, 1.5], curve: [-9, -10], sweeper: [-14, 1], change: [14, 5.5], splitter: [11, 3], fork: [8, 1],
}
/** 투구폼의 팔 각도(도, 0 옆·90 위) */
export const ARM_ANGLE: Record<ArmSlot, number> = { over: 55, three: 38, side: 10, under: -30 }

export const THROW = {
  shoulder: 0.67, sideBase: -0.10,    // 릴리스 높이 = 키×shoulder + 팔×sin(각), 좌우 = sideBase + 팔×cos(각)
  ext: 1.95, extHeight: 188,          // 키 188cm의 익스텐션(m). 키에 비례하고 팔 길이 차이만큼 더한다
  breakRating: 0.25,                  // 구위·무브먼트 100이면 움직임 +25%(포심 밖은 포심과의 차이)
  breakProf: 0.15,                    // 숙련도 0이면 움직임 −15%(70부터 온전)
  mphSd: 0.8,
  sd: 16, sdTall: 1.15,               // 능력치 50의 도착 오차 표준편차(cm, 좌우). 높이는 sdTall배. 목표에서 평균 약 24cm(공개 추정 9~13인치)
  sdProf: 0.2,                        // 숙련도 0이면 오차 +20%
  wild: 0.05, wildSd: 2.5,            // 제구 50에서 크게 빠지는 몫(25점 낮을 때마다 2배)과 그때 오차 배수
}

type Prepared = { mph: number; bx: number; bz: number; spread: number; sharp: number }   // bx·bz: 회전 움직임(m, x·z 좌표), spread: 오차 배수, sharp: 보통 능력치에 견준 움직임 크기
export type PitcherThrow = { x: number; y: number; z: number; command: number; control: number; types: Partial<Record<PitchType, Prepared>> }

/** 타석마다 한 번: 투수의 릴리스 지점과 구종별 구속·움직임. delta는 그날의 능력치 가감(피로 등) */
export function prepareThrow(pitcher: Player, delta = 0): PitcherThrow {
  const pit = pitcher.pitch!, slot = armSlotOf(pitcher), rep = repertoireOf(pitcher)
  const mirror = pitcher.throws === 'L' ? 1 : -1   // 우투수의 팔 쪽은 x의 음수
  const angle = (ARM_ANGLE[slot] * Math.PI) / 180, arm = armCm(pitcher) / 100, h = (pitcher.heightCm ?? THROW.extHeight) / 100
  const turn = angle - (ARM_ANGLE.three * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)   // 팔 각도만큼 회전축이 돌아간다
  const ext = (THROW.ext * h * 100) / THROW.extHeight + (arm - (THROW.extHeight * 0.44) / 100)
  const command = pit.command + delta, control = pit.control + delta, types: PitcherThrow['types'] = {}
  for (const t of Object.keys(rep) as PitchType[]) {
    const mix = PITCH_INFO[t].mix, ws = mix.stuff ?? 0, wm = mix.movement ?? 0
    const shape = (ws * (pit.stuff + delta) + wm * (pit.movement + delta)) / (ws + wm)
    const prof = Math.min(rep[t]!, 70) / 70
    const size = (1 + THROW.breakRating * (shape - 50) / 50) * (1 - THROW.breakProf * (1 - prof))
    // 포심은 움직임 전체가, 다른 구종은 포심과 벌어지는 폭이 커진다(좋은 싱커·체인지업은 더 떨어진다)
    const [fa, fu] = BREAK.four, base = t === 'four' ? [0, 0] : [fa, fu]
    const a = base[0] + (BREAK[t][0] - base[0]) * size, up = base[1] + (BREAK[t][1] - base[1]) * size
    types[t] = { mph: mphOf(pit.velocity + delta, 1) + PITCH_INFO[t].mph + ARM[slot].mph, bx: mirror * (a * cos - up * sin) * INCH, bz: (a * sin + up * cos) * INCH, spread: 1 + THROW.sdProf * (1 - prof), sharp: size }
  }
  return { x: mirror * (THROW.sideBase + arm * Math.cos(angle)), y: RUBBER_Y - ext, z: h * THROW.shoulder + arm * Math.sin(angle), command, control, types }
}

/** 공 하나의 비행: t초 뒤 위치 = 릴리스 + v×t + a×t²/2. x·z는 판정 면의 도착점(cm) */
export type Throw = { mph: number; t: number; v: [number, number, number]; a: [number, number, number]; x: number; z: number }

/** 존 가운데 높이로 던질 때 손에서 떠나는 상하 각(도, 위가 +) */
export function launchAngle(p: PitcherThrow, type: PitchType): number {
  const k = p.types[type]!, speed = k.mph * MPH, drag = DRAG * speed * speed, dist = p.y - PLATE_Y
  const t = (speed - Math.sqrt(speed * speed - 2 * drag * dist)) / drag
  return (Math.atan2((0.75 - p.z) / t - ((-G + (2 * k.bz) / (t * t)) * t) / 2, speed) * 180) / Math.PI
}

/** 목표(cm)로 던진다. 오차는 도착점에 더하고, 그 도착점에 닿는 처음 속도를 거꾸로 구한다.
 *  commandShare는 오차를 정하는 능력에서 커맨드의 몫(나머지는 제구, intent.ts). 크게 빠지는 공의 빈도는 늘 제구가 정한다 */
export function throwPitch(p: PitcherThrow, type: PitchType, aim: { x: number; z: number }, rng: Rng, commandShare = 0.5, scatter = 1): Throw {
  const k = p.types[type]!
  const mph = Math.round(normal(rng, k.mph, THROW.mphSd) * 10) / 10
  const skill = commandShare * p.command + (1 - commandShare) * p.control
  const wild = rng.next() < clamp(THROW.wild * scatter * 2 ** ((50 - p.control) / 25), 0.005, 0.3)
  const sd = THROW.sd * scatter * 2 ** ((50 - skill) / 50) * k.spread * (wild ? THROW.wildSd : 1)
  const x = normal(rng, aim.x, sd), z = normal(rng, aim.z, sd * THROW.sdTall)
  const speed = mph * MPH, drag = DRAG * speed * speed, dist = p.y - PLATE_Y
  const t = (speed - Math.sqrt(speed * speed - 2 * drag * dist)) / drag
  const ax = (2 * k.bx) / (t * t), az = -G + (2 * k.bz) / (t * t)
  return { mph, t, v: [(x / 100 - p.x) / t - (ax * t) / 2, -speed, (z / 100 - p.z) / t - (az * t) / 2], a: [ax, drag, az], x, z }
}

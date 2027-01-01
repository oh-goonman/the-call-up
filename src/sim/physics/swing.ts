/**
 * 타격 물리(3단계. 아직 경기에는 쓰지 않는다). 타자는 예상한 궤적으로 공의 도착점·시간을 어림해 스윙을 정하고 배트를 놓는다.
 * 실제 공과의 차이(타이밍, 높이, 배트 길이 방향)가 헛스윙·타구 속도·발사각·좌우각을 만든다.
 */
import { clamp } from '../../util'
import { normal, type Rng } from '../rng'
import { armCm, BODY } from '../body'
import type { Player } from '../types'
import { STYLE_NONE, type BatCause } from './style-causes'
import type { Throw } from './throw'
import { zoneDistance, type Zone } from './strike-zone'

export const SWING = {
  recognized: 0.8,                 // 예상 궤적에서 이번 구종을 알아본 몫. 나머지는 투수의 평균적인 공으로 본다
  anchor: 0.5,                     // 그 구종의 리그 평균보다 빠른 만큼 늦는 몫(느린 공에는 없다)
  timeRef: 0.42, timePower: 2,     // 공이 빨리 올수록(도착 시간이 짧을수록) 눈·배트의 오차가 커진다
  see: 9,                          // 선구 50의 도착점 어림 오차(cm)
  inZone: 0.82, outZone: 0.05, edge: 6,   // 존 안·밖으로 보일 때의 스윙 몫과 경계의 흐릿함(cm)
  batMph: 72, batPower: 0.15, batSd: 3,   // 파워 50의 배트 속도, 점당 증가, 스윙마다의 흔들림(mph)
  timing: 9,                       // 컨택 50의 타이밍 오차(ms)
  height: 3, along: 4,             // 컨택 50의 배트 위치 오차(cm): 높이, 길이 방향
  attack: 10, attackTilt: 40,      // 어택 앵글(도)과 타자의 뜬공−땅볼 성향이 기울이는 폭
  pull: 4, pullTilt: 60,           // 당겨치는 각(도)
  spinPerMs: 2.5, spinPerCm: 0.6, spraySd: 6,   // 타이밍 1ms·몸쪽 1cm마다 타구 방향이 도는 각(도), 남는 흩어짐
  tilt: 0.3,                       // 배트가 기울어 있어, 위를 치면 밀리고 아래를 치면 당겨지는 몫(타구면 각 1°마다)
  adjust: 0.4,                     // 손이 닿는 위치를 옮기고도 남는, 스윗스폿에서 벗어난 몫
  stretch: 35,                     // 몸에서 편한 곳을 이만큼(cm) 벗어나면 배트 위치 오차가 2배(거리의 제곱)
  rise: 0.6,                       // 앞에서 맞을수록 배트가 더 올라가는 각: 1ms 이를 때마다(도)
  lateBat: 0.4,                    // 1ms 늦을 때마다 덜 가속된 배트 속도(mph)
  radius: 6.96,                    // 배트와 공의 반지름 합(cm)
  q: 0.2, sweet: 22,               // 반발 계수(스윗스폿)와 거기서 벗어난 거리에 따른 감소 폭(cm)
  reachPerCm: 0.8,                 // 팔이 1cm 길면 스윗스폿이 바깥으로 가는 거리(cm)
}

export type Hitter = { left: boolean; bat: number; attack: number; pull: number; see: number; timing: number; place: number; sweet: number; cause: BatCause }

export function prepareHitter(batter: Player, left: boolean, delta = 0, cause: BatCause = STYLE_NONE.bat): Hitter {
  const b = batter.bat, d = batter.dist
  const scale = (rating: number) => 2 ** ((50 - (rating + delta)) / 50)
  return {
    left, cause,
    bat: SWING.batMph + SWING.batPower * (b.power + delta - 50) + cause.bat,
    attack: SWING.attack + SWING.attackTilt * (d.FB - d.GB + 0.16),
    pull: SWING.pull + SWING.pullTilt * (d.pull - 0.4),
    see: SWING.see * scale(b.eye) * cause.see,
    timing: SWING.timing * scale(b.contact) * cause.timing,
    place: scale(b.contact) * cause.place,
    sweet: SWING.reachPerCm * (armCm(batter) - BODY.height * BODY.arm),
  }
}

/** 타자가 어림한 공: 도착점(cm)과 타이밍이 어긋나는 시간(ms, +면 늦다) */
export type Seen = { x: number; z: number; late: number }
/** expect: 타자가 예상한 회전 움직임(m)과 도착 시간(초) */
export function see(th: Throw, actual: { bx: number; bz: number }, expect: { bx: number; bz: number; t: number }): Seen {
  return { x: th.x - (actual.bx - expect.bx) * 100, z: th.z - (actual.bz - expect.bz) * 100, late: (expect.t - th.t) * 1000 }
}
const hurry = (t: number) => (SWING.timeRef / t) ** SWING.timePower

/** 스윙할 확률. count는 카운트에 따른 적극성 배수, widen은 넓혀 잡는 폭(cm) */
export function swingChance(h: Hitter, s: Seen, th: Throw, zone: Zone, count: number, widen: number, rng: Rng): number {
  const sd = h.see * hurry(th.t)
  const d = zoneDistance(normal(rng, s.x, sd), normal(rng, s.z, sd), zone)
  const inside = 1 / (1 + Math.exp((d - widen - h.cause.widen) / SWING.edge))
  return clamp((SWING.outZone + (SWING.inZone - SWING.outZone) * inside) * count, 0, 0.97)
}

export type Contact = { ev: number; la: number; pull: number }   // pull: 가운데에서 당기는 쪽(+)으로 벌어진 각(도)
/** 휘두른 결과. 빗나가면 null */
export function hit(h: Hitter, s: Seen, th: Throw, zone: Zone, twoStrikes: boolean, rng: Rng): Contact | null {
  const rush = hurry(th.t)
  const far = 1 + (((h.left ? -1 : 1) * th.x - h.sweet) ** 2 + (th.z - (zone.top + zone.bottom) / 2) ** 2) / SWING.stretch ** 2
  const late = normal(rng, s.late, h.timing * rush)
  const place = h.place * (twoStrikes ? h.cause.twoPlace : 1)
  const out = h.left ? -1 : 1   // 바깥쪽을 +로
  const speed = th.mph * 0.92   // 판정 면에 왔을 때의 구속
  const descend = (Math.atan2(-(th.v[2] + th.a[2] * th.t), -(th.v[1] + th.a[1] * th.t)) * 180) / Math.PI
  // 배트는 어림한 높이에 놓는다. 늦거나 이르면 만나는 깊이가 달라져 배트 궤도와 공 궤도의 기울기 차이만큼 더 어긋난다
  const depth = (speed * 0.44704 * late) / 10   // cm
  const dz = th.z - normal(rng, s.z, SWING.height * place * rush * far) + depth * (Math.tan((h.attack * Math.PI) / 180) - Math.tan((descend * Math.PI) / 180))
  // 배트 길이 방향: 어림한 좌우 위치를 쫓되 스윗스폿이 편한 곳(팔 길이)에서 벗어난 거리가 타구를 죽인다
  const along = SWING.adjust * (out * th.x - h.sweet) + normal(rng, out * (th.x - s.x), SWING.along * place * far)
  if (Math.abs(dz) >= SWING.radius || Math.abs(late) > 30 || Math.abs(along) > 38) return null
  const face = Math.asin(dz / SWING.radius)
  const q = clamp(SWING.q * (1 - (along / SWING.sweet) ** 2), -0.15, SWING.q)
  const bat = normal(rng, h.bat + (twoStrikes ? h.cause.twoBat : 0), SWING.batSd) - SWING.lateBat * Math.max(0, late)
  return {
    ev: (q * speed + (1 + q) * bat) * (0.5 + 0.5 * Math.cos(face)),
    la: h.attack - SWING.rise * late + (1.1 * face * 180) / Math.PI,
    pull: normal(rng, h.pull - SWING.spinPerMs * late - SWING.spinPerCm * out * th.x - (SWING.tilt * face * 180) / Math.PI, SWING.spraySd),
  }
}

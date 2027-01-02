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
  recognized: 0.9,                 // 예상 궤적에서 이번 구종을 알아본 몫. 나머지는 노리고 있던 속구로 본다
  dull: 0.5,                       // 움직임이 보통보다 작은 공은 알아본 타자가 이 몫만큼 실제 움직임대로 읽는다
  sharp: 2.5,                      // 배트 위치 오차가 움직임 크기(보통 = 1)의 이 거듭제곱 배. 많이 휘는 공일수록 맞히기 어렵다
  pop: 0.04, popFree: 2,           // 속구보다 위로 솟아 나오는 공(커브)은 알아보기 쉽다: popFree도를 넘는 1도마다 더 알아보는 몫
  eyeKnow: 0.02, knowMax: 0.97,    // 선구 100이 더 알아보는 몫과 그 상한
  anchor: 0.25, anchorSoft: 8,      // 그 구종의 리그 평균보다 빠르면 늦는 몫. 느린 쪽으로는 완만하게 줄어든다(ms)
  hurryBat: 0.04,                  // 그 구종의 리그 평균보다 1ms 빨리 오는 공에 덜 가속되는 배트 속도(mph). 느리면 더 붙는다
  timeRef: 0.42, timePower: 2,     // 공이 빨리 올수록(도착 시간이 짧을수록) 눈·배트의 오차가 커진다
  see: 9,                          // 선구 50의 도착점 어림 오차(cm). 스윙 결정의 흐릿함은 이 오차뿐이다
  eyeSee: 0.4, eyeChase: 2.8,      // 선구 50점마다 어림 오차·존 밖 스윙이 2의 몇 제곱 배로 바뀌는가
  inZone: 0.78, outZone: 0.115,    // 존 안·밖으로 보일 때의 스윙 몫. 밖으로 보인 공을 참는 것은 선구안에 달렸다
  batMph: 72.1, batPower: 0.15, batSd: 4,   // 파워 50의 배트 속도, 점당 증가, 스윙마다의 흔들림(mph)
  contact: 1.8,                    // 컨택 50점마다 타이밍·배트 위치 오차가 2의 몇 제곱 배로 바뀌는가
  timing: 7.4,                     // 컨택 50의 타이밍 오차(ms)
  height: 1.9, along: 3,             // 컨택 50의 배트 위치 오차(cm): 높이, 길이 방향
  attack: 14, attackTilt: 8,       // 어택 앵글(도)과 타자의 뜬공−땅볼 성향이 기울이는 폭
  pull: 4, pullTilt: 60,           // 당겨치는 각(도)
  spinPerMs: 2.5, spinPerCm: 0.6, spraySd: 6,   // 타이밍 1ms·몸쪽 1cm마다 배트가 도는 각(도), 남는 흩어짐
  tilt: 27,                        // 배트가 아래로 기운 각(도). 위를 치면 밀리고 아래를 치면 당겨진다
  grip: 5 / 7,                     // 비껴 맞을 때 접선 방향 속도가 남는 몫(구르는 접촉)
  undercut: 1.1, underTilt: 2.2,   // 공을 띄우려고 배트를 공 중심보다 이만큼(cm) 아래로 넣는다. 뜬공 성향일수록 더 깊이
  heightFollow: 0.95,              // 배트가 공 높이를 따라가는 몫. 낮은 공은 위를, 높은 공은 아래를 친다
  adjust: 0.4,                     // 손이 닿는 위치를 옮기고도 남는, 스윗스폿에서 벗어난 몫
  stretch: 26,                     // 몸에서 편한 곳을 이만큼(cm) 벗어나면 배트 위치 오차가 2배(거리의 제곱)
  rise: 0.6,                       // 앞에서 맞을수록 배트가 더 올라가는 각: 1ms 이를 때마다(도)
  lateBat: 0.4,                    // 1ms 늦을 때마다 덜 가속된 배트 속도(mph)
  radius: 6.96,                    // 배트와 공의 반지름 합(cm)
  q: 0.2, sweet: 16,               // 반발 계수(스윗스폿)와 거기서 벗어난 거리에 따른 감소 폭(cm)
  reachPerCm: 0.8,                 // 팔이 1cm 길면 스윗스폿이 바깥으로 가는 거리(cm)
}

export type Hitter = { left: boolean; under: number; chase: number; know: number; bat: number; attack: number; pull: number; see: number; timing: number; place: number; sweet: number; cause: BatCause }

export function prepareHitter(batter: Player, left: boolean, delta = 0, cause: BatCause = STYLE_NONE.bat): Hitter {
  const b = batter.bat, d = batter.dist
  const scale = (rating: number) => 2 ** ((50 - (rating + delta)) / 50)
  return {
    left, cause,
    under: SWING.undercut + SWING.underTilt * (d.FB - d.GB + 0.16),
    chase: scale(b.eye) ** SWING.eyeChase,
    know: SWING.recognized + (SWING.eyeKnow * (b.eye + delta - 50)) / 50,
    bat: SWING.batMph + SWING.batPower * (b.power + delta - 50) + cause.bat,
    attack: SWING.attack + SWING.attackTilt * (d.FB - d.GB + 0.16),
    pull: SWING.pull + SWING.pullTilt * (d.pull - 0.4) + cause.pull,
    see: SWING.see * scale(b.eye) ** SWING.eyeSee * cause.see,
    timing: SWING.timing * scale(b.contact) ** SWING.contact * cause.timing,
    place: scale(b.contact) ** SWING.contact * cause.place,
    sweet: SWING.reachPerCm * (armCm(batter) - BODY.height * BODY.arm),
  }
}

/** 타자가 어림한 공: 도착점(cm)과 타이밍이 어긋나는 시간(ms, +면 늦다) */
export type Seen = { x: number; z: number; late: number; faster?: number; sharp?: number }   // faster: 그 구종의 리그 평균보다 빨리 오는 시간(ms)
/** expect: 타자가 예상한 회전 움직임(m)과 도착 시간(초) */
export function see(th: Throw, actual: { bx: number; bz: number }, expect: { bx: number; bz: number; t: number }): Seen {
  return { x: th.x - (actual.bx - expect.bx) * 100, z: th.z - (actual.bz - expect.bz) * 100, late: (expect.t - th.t) * 1000 }
}
/** 구종을 알아보는 몫. pop은 속구보다 위로 솟아 나오는 각(도), hide는 투수가 감추는 몫 */
export const knows = (h: Hitter, pop: number, hide: number): number => clamp(h.know + SWING.pop * Math.max(0, pop - SWING.popFree) - hide, 0, SWING.knowMax)
const hurry = (t: number) => (SWING.timeRef / t) ** SWING.timePower

/** 구종의 리그 평균보다 ms만큼 빠른 공에 늦는 시간. 평균에서 0이고 매끄럽게 늘어난다 */
export const anchorLate = (fasterMs: number): number => SWING.anchor * SWING.anchorSoft * (Math.log1p(Math.exp(fasterMs / SWING.anchorSoft)) - Math.LN2)

/** 스윙할 확률. count는 카운트에 따른 적극성 배수, widen은 넓혀 잡는 폭(cm) */
export function swingChance(h: Hitter, s: Seen, th: Throw, zone: Zone, count: number, widen: number, rng: Rng): number {
  const sd = h.see * hurry(th.t)
  const inside = zoneDistance(normal(rng, s.x, sd), normal(rng, s.z, sd), zone) <= widen + h.cause.widen
  return clamp((inside ? SWING.inZone : SWING.outZone * h.chase) * count, 0, 0.97)
}

export type Contact = { ev: number; la: number; pull: number }   // pull: 가운데에서 당기는 쪽(+)으로 벌어진 각(도)
const RAD = Math.PI / 180
/**
 * 배트와 공의 충돌. 속도는 [당기는 쪽, 투수 쪽, 위](mph). face는 충돌선에서 공이 위로 비낀 각(rad), turn·attack은 배트가 나가는 방향(도).
 * 배트에서 본 공의 속도 가운데 타구면에 수직인 몫은 q배로 튕기고, 접선 몫은 grip만큼 남는다. 정면이면 q×투구 + (1+q)×배트
 */
export function collide(pitch: number, descend: number, bat: number, attack: number, turn: number, face: number, q: number): Contact | null {
  const ch = Math.cos(turn * RAD), sh = Math.sin(turn * RAD)
  const vb = [bat * Math.cos(attack * RAD) * sh, bat * Math.cos(attack * RAD) * ch, bat * Math.sin(attack * RAD)]
  const w = [-vb[0], -pitch * Math.cos(descend * RAD) - vb[1], -pitch * Math.sin(descend * RAD) - vb[2]]
  // 타구면 수직 방향: 정면에서 face만큼 위아래로. 배트가 기울어 있어 "위"는 밀어치는 쪽으로 눕는다
  const elev = Math.atan2(-w[2], Math.hypot(w[0], w[1])), c = [Math.cos(elev) * sh, Math.cos(elev) * ch, Math.sin(elev)]   // 좌우는 배럴에 수직(turn), 높낮이는 상대 속도
  const ct = Math.cos(SWING.tilt * RAD), st = Math.sin(SWING.tilt * RAD), lean = [-st * ch, st * sh, ct]
  const along = lean[0] * c[0] + lean[1] * c[1] + lean[2] * c[2], up = [0, 1, 2].map(i => lean[i] - along * c[i]), len = Math.hypot(up[0], up[1], up[2])
  const n = [0, 1, 2].map(i => Math.cos(face) * c[i] + (Math.sin(face) * up[i]) / len)
  const dot = w[0] * n[0] + w[1] * n[1] + w[2] * n[2]
  if (dot >= 0) return null
  const out = [0, 1, 2].map(i => { const vn = dot * n[i]; return vb[i] - q * vn + SWING.grip * (w[i] - vn) })
  const flat = Math.hypot(out[0], out[1])
  return { ev: Math.hypot(flat, out[2]), la: Math.atan2(out[2], flat) / RAD, pull: Math.atan2(out[0], out[1]) / RAD }
}

/** 휘두른 결과. 빗나가면 null */
export function hit(h: Hitter, s: Seen, th: Throw, zone: Zone, twoStrikes: boolean, rng: Rng, note?: { late?: number }): Contact | null {
  const rush = hurry(th.t)
  const far = 1 + (((h.left ? -1 : 1) * th.x - h.sweet) ** 2 + (th.z - (zone.top + zone.bottom) / 2) ** 2) / SWING.stretch ** 2
  const late = normal(rng, s.late, h.timing * rush)
  if (note) note.late = late
  const place = h.place * (twoStrikes ? h.cause.twoPlace : 1) * (s.sharp ?? 1) ** SWING.sharp
  const out = h.left ? -1 : 1   // 바깥쪽을 +로
  const speed = th.mph * 0.92   // 판정 면에 왔을 때의 구속
  const descend = (Math.atan2(-(th.v[2] + th.a[2] * th.t), -(th.v[1] + th.a[1] * th.t)) * 180) / Math.PI
  // 배트는 어림한 높이에 놓는다. 늦거나 이르면 만나는 깊이가 달라져 배트 궤도와 공 궤도의 기울기 차이만큼 더 어긋난다
  const depth = (speed * 0.44704 * late) / 10   // cm
  const attack = h.attack - SWING.rise * late, mid = (zone.top + zone.bottom) / 2
  const dz = h.under + th.z - normal(rng, mid + SWING.heightFollow * (s.z - mid), SWING.height * place * rush * far) + depth * (Math.tan(h.attack * RAD) - Math.tan(descend * RAD))
  // 배트 길이 방향: 어림한 좌우 위치를 쫓되 스윗스폿이 편한 곳(팔 길이)에서 벗어난 거리가 타구를 죽인다
  const along = SWING.adjust * (out * th.x - h.sweet) + normal(rng, out * (th.x - s.x), SWING.along * place * far)
  if (Math.abs(dz) >= SWING.radius || Math.abs(late) > 30 || Math.abs(along) > 38) return null
  const face = Math.asin(dz / SWING.radius)
  const q = clamp(SWING.q * (1 - (along / SWING.sweet) ** 2), -0.15, SWING.q)
  const bat = normal(rng, h.bat + (twoStrikes ? h.cause.twoBat : 0), SWING.batSd) - SWING.lateBat * Math.max(0, late) - SWING.hurryBat * (s.faster ?? 0)
  const turn = normal(rng, h.pull - SWING.spinPerMs * late - SWING.spinPerCm * out * th.x, SWING.spraySd)
  return collide(speed, descend, bat, attack, turn, face, q)
}

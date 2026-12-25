/**
 * 타구 비행 물리(2차원: 진행 방향과 높이). 중력, 공기 저항, 역회전에 따른 양력(마그누스)으로 궤적을 적분한다.
 * 경기 중에는 적분하지 않는다. 처음 쓸 때 (타구 속도 × 발사각) 격자를 공기 밀도와 바람 몇 단계마다 한 번 만들어 두고 보간으로 읽는다.
 * 단위는 바깥(경기 코드)에 맞춰 mph, 도, 피트, 초를 쓰고 안에서만 SI를 쓴다.
 */
const G = 9.81
const MPH = 0.44704, FT = 0.3048
const MASS = 0.145, RADIUS = 0.0366, AREA = Math.PI * RADIUS * RADIUS
const RHO0 = 1.2                // 기준 공기 밀도(해수면, 약 22°C)
const H0 = 3 * FT               // 타구가 떠나는 높이(3피트)
export const FLIGHT = { cd: 0.42, cdSlope: 0.012, liftPerSpin: 1.2, liftMax: 0.5, spinPerDeg: 55, spinMax: 2800, dt: 0.01 }   // 항력 계수는 느릴수록 크고(30m/s에서 cd) 빠를수록 작아진다(항력 위기)

/** 발사각이 클수록 역회전이 많다(rpm). 땅볼 쪽은 앞회전(음수) */
export const backspinRpm = (laDeg: number): number => Math.max(-FLIGHT.spinMax, Math.min(FLIGHT.spinMax, FLIGHT.spinPerDeg * laDeg))

/** 기온(°C)과 고도(m)에서 기준(해수면 22°C) 대비 공기 밀도 비 */
export const airDensityRatio = (tempC: number, altitudeM: number): number => Math.exp(-altitudeM / 8400) * (295.15 / (tempC + 273.15))

export type Flight = { range: number; hang: number; apex: number; height: (x: number) => number; drift: number }   // drift: 옆바람 1 mph당 낙하 지점까지 옆으로 밀리는 거리(피트)
export const DIST_SAMPLES = [150, 200, 250, 300, 325, 350, 375, 400, 425, 450, 475] as const

/**
 * 한 타구의 궤적을 적분한다. windMph는 진행 방향 바람 성분(+면 순풍). 거리 단위는 피트.
 * 돌려주는 값: 착지 거리(range), 체공 시간(hang), 정점 높이(apex), 샘플 거리에서의 높이.
 */
export function integrate(evMph: number, laDeg: number, rho: number, windMph = 0, crossMph = 0): { range: number; hang: number; apex: number; heights: number[]; drift: number } {
  const v0 = evMph * MPH, la = (laDeg * Math.PI) / 180, wind = windMph * MPH, cross = crossMph * MPH
  const omega = (backspinRpm(laDeg) * 2 * Math.PI) / 60
  let x = 0, y = H0, z = 0, vx = v0 * Math.cos(la), vy = v0 * Math.sin(la), vz = 0, t = 0, apex = y
  const heights = new Array<number>(DIST_SAMPLES.length).fill(0), done = new Array<boolean>(DIST_SAMPLES.length).fill(false)
  // 옆바람(cross, +면 좌우각이 커지는 쪽, 즉 우익 쪽으로 부는 성분)은 저항으로 공을 옆으로 끈다. 옆바람이 없으면 2차원과 같다
  const acc = (vx: number, vy: number, vz = 0): [number, number, number] => {
    const rx = vx - wind, ry = vy, rz = vz - cross, v = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-9
    const cd = Math.max(0.25, Math.min(0.55, FLIGHT.cd + FLIGHT.cdSlope * (30 - v)))
    const cl = Math.max(-FLIGHT.liftMax, Math.min(FLIGHT.liftMax, (FLIGHT.liftPerSpin * RADIUS * omega) / v))
    const q = 0.5 * RHO0 * rho * AREA * v / MASS   // = 0.5·ρ·A·v/m (rho는 기준 대비 비)
    // 저항은 상대 속도 반대 방향, 양력은 상대 속도에 수직(역회전이면 위쪽: (−ry, rx) 방향)
    return [-q * (cd * rx + cl * ry), -G + q * (cl * rx - cd * ry), -q * cd * rz]
  }
  const dt = FLIGHT.dt
  while (y > 0 && t < 12) {
    const [ax, ay, az] = acc(vx, vy, vz)
    const mx = vx + 0.5 * dt * ax, my = vy + 0.5 * dt * ay, mz = vz + 0.5 * dt * az
    const [bx, by, bz] = acc(mx, my, mz)
    const nx = x + dt * mx, ny = y + dt * my
    // 샘플 거리를 지나는 순간의 높이(선형 보간). 올라가는 구간에서는 처음 지날 때만 기록한다
    for (let i = 0; i < DIST_SAMPLES.length; i++) {
      const d = DIST_SAMPLES[i] * FT
      if (!done[i] && x < d && nx >= d) { heights[i] = (y + ((d - x) / (nx - x)) * (ny - y)) / FT; done[i] = true }
    }
    x = nx; y = ny; z += dt * mz; vx += dt * bx; vy += dt * by; vz += dt * bz; t += dt
    if (y > apex) apex = y
  }
  return { range: x / FT, hang: t, apex: apex / FT, heights, drift: z / FT }
}

// ───────── 비행 표 ─────────
export const EV_GRID = { min: 40, max: 120, step: 5 }
export const LA_GRID = { min: -10, max: 70, step: 5 }
/** 공기 밀도(기준 대비)와 바람(mph) 층. 층 사이는 선형 보간, 바깥은 끝 층 값으로 막는다 */
export const RHO_LAYERS = [0.72, 0.8, 0.93, 1.06] as const
export const WIND_LAYERS = [-15, 0, 15] as const
const NEV = (EV_GRID.max - EV_GRID.min) / EV_GRID.step + 1, NLA = (LA_GRID.max - LA_GRID.min) / LA_GRID.step + 1
const NV = 4 + DIST_SAMPLES.length   // range, hang, apex, heights…, 옆바람 1 mph당 밀림

const layers: (Float32Array | undefined)[] = []
function layer(ri: number, wi: number): Float32Array {
  const key = ri * WIND_LAYERS.length + wi
  let t = layers[key]
  if (!t) {
    t = new Float32Array(NEV * NLA * NV)
    for (let i = 0; i < NEV; i++) for (let j = 0; j < NLA; j++) {
      const r = integrate(EV_GRID.min + i * EV_GRID.step, LA_GRID.min + j * LA_GRID.step, RHO_LAYERS[ri], WIND_LAYERS[wi])
      const o = (i * NLA + j) * NV
      t[o] = r.range; t[o + 1] = r.hang; t[o + 2] = r.apex
      for (let k = 0; k < DIST_SAMPLES.length; k++) t[o + 3 + k] = r.heights[k]
      // 옆바람 밀림은 작을 때 풍속에 거의 비례한다: 10 mph로 적분해 1 mph당 값으로 둔다(비거리·높이는 옆바람 없는 적분을 쓴다)
      t[o + NV - 1] = integrate(EV_GRID.min + i * EV_GRID.step, LA_GRID.min + j * LA_GRID.step, RHO_LAYERS[ri], WIND_LAYERS[wi], 10).drift / 10
    }
    layers[key] = t
  }
  return t
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** 정렬된 층 값에서 (아래 층 번호, 가중치) */
function bracket(vals: readonly number[], v: number): [number, number] {
  const c = clamp(v, vals[0], vals[vals.length - 1])
  let i = 0
  while (i < vals.length - 2 && c > vals[i + 1]) i++
  return [i, (c - vals[i]) / (vals[i + 1] - vals[i])]
}

/**
 * 타구 속도(mph)·발사각(도)·공기 밀도 비·진행 방향 바람(mph, +순풍)으로 비행을 읽는다.
 * height(x)는 x피트 지점의 높이(피트). 그 지점에 닿기 전에 떨어졌으면 0.
 */
export function flightOf(evMph: number, laDeg: number, rho = 1, windMph = 0): Flight {
  const ef = clamp((evMph - EV_GRID.min) / EV_GRID.step, 0, NEV - 1.0001), lf = clamp((laDeg - LA_GRID.min) / LA_GRID.step, 0, NLA - 1.0001)
  const ei = Math.floor(ef), li = Math.floor(lf), eu = ef - ei, lu = lf - li
  const [ri, ru] = bracket(RHO_LAYERS, rho), [wi, wu] = bracket(WIND_LAYERS, windMph)
  // 보간에 쓰는 격자점(표, 위치, 가중치)만 모아 두고, 비거리·체공·정점은 바로, 지점별 높이는 물을 때 계산한다
  const tabs: Float32Array[] = [], offs: number[] = [], ws: number[] = []
  let range = 0, hang = 0, apex = 0, drift = 0
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const wab = (a ? ru : 1 - ru) * (b ? wu : 1 - wu)
    if (wab === 0) continue
    const t = layer(ri + a, wi + b)
    for (let c = 0; c < 2; c++) for (let d = 0; d < 2; d++) {
      const w = wab * (c ? eu : 1 - eu) * (d ? lu : 1 - lu)
      if (w === 0) continue
      const o = ((ei + c) * NLA + (li + d)) * NV
      tabs.push(t); offs.push(o); ws.push(w)
      range += w * t[o]; hang += w * t[o + 1]; apex += w * t[o + 2]; drift += w * t[o + NV - 1]
    }
  }
  const h = (k: number): number => { let v = 0; for (let i = 0; i < ws.length; i++) v += ws[i] * tabs[i][offs[i] + 3 + k]; return v }
  const height = (x: number): number => {
    if (x <= 0) return 3
    if (x > range) return 0
    if (x <= DIST_SAMPLES[0]) return 3 + (h(0) - 3) * (x / DIST_SAMPLES[0])
    for (let k = 0; k < DIST_SAMPLES.length - 1; k++) {
      if (x <= DIST_SAMPLES[k + 1]) { const a = h(k); return a + (h(k + 1) - a) * ((x - DIST_SAMPLES[k]) / (DIST_SAMPLES[k + 1] - DIST_SAMPLES[k])) }
    }
    return h(DIST_SAMPLES.length - 1)
  }
  return { range, hang, apex, height, drift }
}

/** 담장(거리 d피트, 높이 h피트)을 넘는가: 담장 거리까지 날아가고 그 지점 높이가 담장보다 높다 */
export const clearsWall = (f: Flight, distFt: number, heightFt: number): boolean => f.range > distFt && f.height(distFt) > heightFt

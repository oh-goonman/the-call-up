/** 리그 환경 배수. 1이면 그대로다. 레벨·시즌·구장의 배수를 곱해 한 경기에 넘긴다 */
export type Env = { k: number; bb: number; hr: number; hit: number; xbh: number; sb: number; err: number; wp: number }

export const NEUTRAL: Env = { k: 1, bb: 1, hr: 1, hit: 1, xbh: 1, sb: 1, err: 1, wp: 1 }

export const combineEnv = (...list: (Partial<Env> | undefined)[]): Env => {
  const out = { ...NEUTRAL }
  for (const e of list) if (e) for (const key of Object.keys(out) as (keyof Env)[]) out[key] *= e[key] ?? 1
  return out
}

/** 승부처에서 부담감 1당 능력치 가감: 압박(+)은 깎이고, 홀가분(−)은 절반만 더해진다 */
export const PRESS_CLUTCH = { up: 0.6, down: 0.3 } as const
export const pressureDelta = (p: number | undefined): number => !p ? 0 : p > 0 ? -PRESS_CLUTCH.up * p : -PRESS_CLUTCH.down * p

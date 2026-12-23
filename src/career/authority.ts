import type { NpcRole } from '../npc/state'

/**
 * 주변인물 4자의 권한 표. 업무마다 ● 최종 결정권, ○ 의견 제시권, △ 필요시 관여, — 관여하지 않음.
 * 요청은 ●에게 가고, ○와 △의 의견은 수락 확률에 얹힌다(opinions.ts).
 */
export type Stake = '●' | '○' | '△' | '—'
export type Staff = 'manager' | 'coach' | 'front' | 'analyst'
export const STAFF: Staff[] = ['manager', 'coach', 'front', 'analyst']

export const DUTIES = {
  order:      { name: '타순 구성',        s: ['●', '○', '—', '○'] },
  start:      { name: '선발 및 교체',     s: ['●', '○', '—', '○'] },
  penRole:    { name: '투수 보직',        s: ['●', '○', '—', '○'] },
  tactic:     { name: '경기 전술',        s: ['●', '○', '—', '○'] },
  slumpUse:   { name: '부진 선수 기용',   s: ['●', '○', '△', '○'] },
  hotUse:     { name: '호조 선수 기용',   s: ['●', '○', '—', '○'] },
  tech:       { name: '기술적 교정',      s: ['○', '●', '—', '○'] },
  mental:     { name: '심리적 관리',      s: ['●', '●', '—', '○'] },
  training:   { name: '훈련 방식',        s: ['○', '●', '△', '○'] },
  position:   { name: '포지션 전환',      s: ['●', '●', '△', '○'] },
  prospect:   { name: '유망주 육성',      s: ['○', '●', '○', '○'] },
  callup:     { name: '콜업·강등',        s: ['○', '○', '●', '○'] },
  fa:         { name: 'FA 영입',          s: ['○', '○', '●', '○'] },
  trade:      { name: '트레이드',         s: ['○', '○', '●', '○'] },
  renew:      { name: '재계약·방출',      s: ['○', '○', '●', '○'] },
  staff:      { name: '직원 영입·해임',   s: ['△', '△', '●', '△'] },
  budget:     { name: '재정 및 예산',     s: ['△', '△', '●', '△'] },
  direction:  { name: '구단 운영 방향',   s: ['○', '○', '●', '○'] },
  data:       { name: '데이터 분석 및 보고', s: ['○', '○', '○', '●'] },
} as const satisfies Record<string, { name: string; s: readonly [Stake, Stake, Stake, Stake] }>
export type Duty = keyof typeof DUTIES

export const stakeOf = (duty: Duty, who: Staff): Stake => DUTIES[duty].s[STAFF.indexOf(who)]
export const deciders = (duty: Duty): Staff[] => STAFF.filter(r => stakeOf(duty, r) === '●')
export const advisers = (duty: Duty): Staff[] => STAFF.filter(r => stakeOf(duty, r) === '○')
export const isStaff = (r: NpcRole): r is Staff => (STAFF as string[]).includes(r)

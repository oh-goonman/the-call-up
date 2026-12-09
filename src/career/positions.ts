import type { FieldPosition } from '../sim/types'

// Task 7에서 후보 생성·수락·거절 로직이 이 파일에 붙는다. 타입은 Task 6의 Decisions가 먼저 쓴다.
export type PositionCandidate = { kind: 'change' | 'expand'; position: FieldPosition; reason: 'blocked' | 'misfit' | 'opportunity' }

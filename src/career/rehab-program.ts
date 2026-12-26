import { PART_KO } from './injury-cause'
import type { InjuryPart, Rating, World } from './world'

/**
 * 부상 중 재활 훈련(내 선수, 무조건 받는다). 다친 부위와 회복 단계에 따라 그날의 프로그램이 정해진다.
 * 안정기(처음 30%)는 쉬며 회복만 하고, 회복기(30~80%)는 다치지 않은 곳을 유지하는 훈련을, 복귀 준비기(마지막 20%)는 다친 곳을 실전에 맞춰 되살리는 훈련을 한다.
 * 경험치는 평소 훈련의 4분의 1쯤이다. 회복 일수는 바꾸지 않는다(복귀 일정은 메디컬이 정한다).
 */
export type RehabStage = 'settle' | 'recover' | 'ready'
export const STAGE_KO: Record<RehabStage, string> = { settle: '안정기', recover: '회복기', ready: '복귀 준비기' }
const STAGE_AT = { recover: 0.3, ready: 0.8 }

type Plan = { text: string; exp: Partial<Record<Rating, number>> }
type Kind = 'arm' | 'hand' | 'trunk' | 'leg' | 'head'
const KIND: Record<InjuryPart, Kind> = { shoulder: 'arm', elbow: 'arm', forearm: 'arm', hand: 'hand', trunk: 'trunk', leg: 'leg', knee: 'leg', ankle: 'leg', head: 'head' }

/** [부위 종류][단계] → [투수, 타자] 프로그램 */
const PLANS: Record<Kind, Record<Exclude<RehabStage, 'settle'>, [Plan, Plan]>> = {
  arm: {
    recover: [{ text: '하체·체력 운동으로 몸을 유지합니다(던지지 않음)', exp: { stamina: 1 } }, { text: '하체 운동과 투구 인식 훈련을 합니다(던지지 않음)', exp: { speed: 1, eye: 1 } }],
    ready: [{ text: '롱토스와 불펜 투구로 단계를 올립니다', exp: { velocity: 0.5, stuff: 0.5, movement: 0.5 } }, { text: '송구 거리를 늘리며 수비 감각을 되살립니다', exp: { arm: 1, fielding: 0.5 } }],
  },
  hand: {
    recover: [{ text: '하체·체력 운동을 합니다(공을 쥐지 않음)', exp: { stamina: 1 } }, { text: '하체 운동과 투구 인식 훈련을 합니다(배트를 쥐지 않음)', exp: { speed: 1, eye: 0.5 } }],
    ready: [{ text: '그립을 되살리며 제구 위주로 던집니다', exp: { command: 1, control: 0.5 } }, { text: '티배팅부터 다시 배트를 쥡니다', exp: { contact: 1, power: 0.5 } }],
  },
  trunk: {
    recover: [{ text: '코어 안정화 운동과 가벼운 섀도 피칭을 합니다', exp: { control: 0.5, command: 0.5 } }, { text: '코어 안정화 운동과 투구 인식 훈련을 합니다', exp: { eye: 1 } }],
    ready: [{ text: '회전 운동을 늘리며 구위를 되살립니다', exp: { velocity: 0.5, stuff: 0.5 } }, { text: '회전 운동을 늘리며 스윙 힘을 되살립니다', exp: { power: 1 } }],
  },
  leg: {
    recover: [{ text: '상체 운동과 앉아서 하는 제구 훈련을 합니다', exp: { control: 1, command: 1 } }, { text: '상체 운동과 투구 인식 훈련을 합니다', exp: { eye: 1 } }],
    ready: [{ text: '러닝과 하체 근력으로 체력을 되살립니다', exp: { stamina: 1 } }, { text: '러닝과 민첩성 훈련으로 주루·수비 감각을 되살립니다', exp: { speed: 1, fielding: 0.5 } }],
  },
  head: {
    recover: [{ text: '뇌진탕 절차에 따라 가벼운 활동만 단계적으로 합니다', exp: {} }, { text: '뇌진탕 절차에 따라 가벼운 활동만 단계적으로 합니다', exp: {} }],
    ready: [{ text: '절차의 마지막 단계로 가벼운 투구를 시작합니다', exp: {} }, { text: '절차의 마지막 단계로 가벼운 타격을 시작합니다', exp: {} }],
  },
}

/** 지금 재활 단계. 다치지 않았으면 null. total은 메디컬이 정한 처음 회복 일수(없으면 지금 남은 일수로 본다) */
export function rehabStage(world: World): RehabStage | null {
  const inj = world.status[world.me.playerId].injury
  if (!inj) return null
  const total = Math.max(inj.daysLeft, world.me.health?.injury?.total ?? inj.daysLeft, 1)
  const done = 1 - inj.daysLeft / total
  return done >= STAGE_AT.ready ? 'ready' : done >= STAGE_AT.recover ? 'recover' : 'settle'
}

/** 오늘의 재활 프로그램: 제목 줄과 쌓을 경험치. 다치지 않았으면 null */
export function rehabPlan(world: World): { title: string; text: string; exp: Partial<Record<Rating, number>> } | null {
  const stage = rehabStage(world), inj = world.status[world.me.playerId].injury
  if (!stage || !inj) return null
  const part = inj.spec.part, where = part ? `${PART_KO[part]} ` : ''
  if (stage === 'settle' || !part) return { title: `${where}재활 · ${STAGE_KO[stage]}`, text: stage === 'settle' ? '통증과 붓기를 가라앉히며 쉽니다' : '메디컬의 기본 재활 일정을 따릅니다', exp: {} }
  const plan = PLANS[KIND[part]][stage][world.players[world.me.playerId].position === 'P' ? 0 : 1]
  return { title: `${where}재활 · ${STAGE_KO[stage]}`, text: plan.text, exp: plan.exp }
}

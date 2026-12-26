import { posKo } from './rules'
import { AGENDAS, AGENDA_KO, type AgendaId, type Decider, type Ruling, type Rulings } from './meeting'
import { dateOfDay } from './schedule'
import { addNews, type NewsGroup, type World } from './world'
import type { Position } from '../sim/types'

/**
 * 월간 5자 회의 회의록(내 구단만). 공개 수준: 안건명·결정자·방침은 범주로, 인물별 의견은 그 사람이 낸 주제의 한 줄, 분석팀 자료는 구간·범주로만 남긴다.
 * 점수·금액·후보 선수·부문별 수치와 반대 의견은 어떤 형태로도 남기지 않는다.
 */
type Role = 'manager' | 'coach' | 'medical' | 'front' | 'analyst'
const ROLE_KO: Record<Role, string> = { manager: '감독', coach: '코치', medical: '메디컬', front: '프런트', analyst: '분석팀' }
const BY_KO: Record<Decider, string> = { front: '프런트', manager: '감독', coach: '코치', medical: '메디컬', 'manager+coach': '감독·코치', 'coach+front': '코치·프런트', 'manager+coach+medical': '감독·코치·메디컬', 'medical+manager': '메디컬·감독' }
const ROLES_OF = (by: Decider): Role[] => by.split('+') as Role[]

/** 인물별로 그 안건에서 내는 의견의 주제(설계 표의 칸) */
const TOPIC: Record<AgendaId, Record<Role, string>> = {
  goal: { manager: '현재 전력 평가', coach: '성장 전망', medical: '선수단 건강 상태 평가', front: '목표 설정', analyst: '예상 승률 분석' },
  slump: { manager: '기용·전술 검토', coach: '기술·심리 문제 파악', medical: '컨디션·부상 이력 점검', front: '전력 보강 검토', analyst: '부진 원인 분석' },
  hot: { manager: '운영 방식 유지 검토', coach: '컨디션 관리', medical: '무리 없는 컨디션 유지', front: '시즌 목표 재검토', analyst: '호조 지속성 분석' },
  balance: { manager: '운용 방식 개선', coach: '취약 부문 지도', medical: '부문별 부상 위험 점검', front: '부족 전력 보강', analyst: '부문별 생산성 분석' },
  boost: { manager: '필요 포지션 제시', coach: '내부 육성 가능성 평가', medical: '영입 선수 신체검사', front: '영입 방향 결정', analyst: '포지션별 전력 분석' },
  generation: { manager: '베테랑·유망주 기용 조정', coach: '유망주 준비 상태 평가', medical: '연령별 부상 위험 평가', front: '선수단 재편', analyst: '연령별 미래 가치 분석' },
  winNow: { manager: '현재 전력 극대화', coach: '단기 성과 집중', medical: '주전 컨디션 관리', front: '적극적 투자', analyst: '우승 가능성 분석' },
  rebuild: { manager: '유망주 기용 확대', coach: '장기 육성 집중', medical: '유망주 성장기 부상 예방', front: '장기 전력 확보', analyst: '미래 경쟁력 분석' },
  tactics: { manager: '전술 수립', coach: '기술적 실행 가능성 평가', medical: '전술 부담에 따른 부상 위험', front: '운영 방향 검토', analyst: '전술별 기대효과 분석' },
  develop: { manager: '실전 기회 제공', coach: '육성 계획 수립', medical: '훈련량 대비 회복 평가', front: '육성 자원 배정', analyst: '성장 추세 분석' },
  fatigue: { manager: '휴식 및 로테이션', coach: '훈련 강도 조절', medical: '회복 지표 기반 휴식 권고', front: '선수층 보강 검토', analyst: '피로도와 성적 관계 분석' },
  injury: { manager: '부상자 기용·로테이션 조정', coach: '재활 중 훈련 조절', medical: '재활 일정과 복귀 시점 판단', front: '선수층 보강 검토', analyst: '부상 이력 분석' },
  finance: { manager: '필요 전력 제시', coach: '필요 자원 제시', medical: '의료 예산 검토', front: '예산 배정', analyst: '투자 대비 기대효과 분석' },
}

const GOAL_KO: Record<string, string> = { title: '우승권', playoff: '포스트시즌 경쟁', mid: '중위권', rebuild: '재건' }
const CAUSE_KO: Record<string, string> = { roster: '전력 부족', condition: '컨디션 관리', skill: '기술·심리', tactics: '기용·전술', luck: '운' }
const SIDE_KO: Record<string, string> = { bats: '타선', arms: '투수진' }

/** 해당 없는 안건의 결정 문구: 왜 지금 방침을 이어 가는지 */
const KEEP: Record<AgendaId, Record<string, string>> = {
  goal: {},
  slump: { even: '흐름이 기대만큼이라 지금처럼 지켜봅니다', early: '아직 판단할 경기가 적어 지켜봅니다', hot: '호조 안건에서 함께 다룹니다' },
  hot: { even: '흐름이 기대만큼이라 평소 운영을 이어 갑니다', early: '아직 판단할 경기가 적어 지켜봅니다', slump: '부진 안건에서 함께 다룹니다' },
  balance: { even: '투타가 고르게 돌아가 지금 운용을 이어 갑니다' },
  boost: { covered: '당장 보강할 자리는 없습니다', noRoom: '얇은 자리가 있지만 예산 여유가 없어 보강을 미룹니다' },
  generation: { mid: '지금 선수단 구성을 이어 갑니다', thinFarm: '고령화가 보이지만 이어받을 유망주가 부족해 세대교체를 미룹니다' },
  winNow: { balanced: '전력 투자는 평소 수준을 지킵니다', rebuild: '리빌딩 쪽으로 기울어 다루지 않습니다' },
  rebuild: { balanced: '장기 계획은 평소대로 갑니다', winNow: '윈나우 쪽으로 기울어 다루지 않습니다' },
  tactics: { fine: '최근 성적이 무난해 지금 전술을 유지합니다', early: '아직 판단할 경기가 적어 지금 전술을 유지합니다' },
  develop: { thin: '육성은 평소 계획대로 갑니다' },
  fatigue: { normal: '선수단 피로가 보통이라 지금 휴식 주기를 유지합니다' },
  injury: { low: '부상자가 적어 지금 관리 방식을 유지합니다' },
  finance: { mid: '예산 안에서 운영하고 있어 지금 예산을 유지합니다' },
}
/** 해당 없는 안건의 분석팀 자료(구간·범주만) */
const CALM: Record<AgendaId, Record<string, string>> = {
  goal: {},
  slump: { even: '최근 흐름: 기대 수준', early: '최근 흐름: 경기 수가 적어 판단 보류', hot: '최근 흐름: 기대보다 좋음' },
  hot: { even: '최근 흐름: 기대 수준', early: '최근 흐름: 경기 수가 적어 판단 보류', slump: '최근 흐름: 기대보다 나쁨' },
  balance: { even: '투타 균형: 고름' },
  boost: { covered: '가장 얇은 자리: 큰 공백 없음', noRoom: '가장 얇은 자리: 공백 있음, 예산 여유 없음' },
  generation: { mid: '연령 구조: 보통', thinFarm: '연령 구조: 고령, 유망주 층 얇음' },
  winNow: { balanced: '전략 기울기: 중간', rebuild: '전략 기울기: 리빌딩 쪽' },
  rebuild: { balanced: '전략 기울기: 중간', winNow: '전략 기울기: 윈나우 쪽' },
  tactics: { fine: '최근 승률: 무난', early: '최근 승률: 경기 수 부족' },
  develop: { thin: '육성 자원: 보통 이하' },
  fatigue: { normal: '피로도: 보통 구간' },
  injury: { low: '부상자 비율: 낮은 구간' },
  finance: { mid: '재정 상태: 예산 안' },
}

/** 방침 결과 문구(범주만) */
function result(id: AgendaId, r: Ruling): string {
  if (r.state === 'none') return KEEP[id][r.note ?? ''] ?? '현 상태를 유지합니다'
  const p = r.policy
  switch (id) {
    case 'goal': return `올 시즌 목표는 ${GOAL_KO[p]}입니다`
    case 'slump': return { reinforce: '전력 보강을 검토합니다', rest: '휴식과 훈련 강도를 조절합니다', coaching: '기술·심리 지도를 늘립니다', lineup: '기용과 전술을 조정합니다', hold: '운의 영향이 커서 지켜봅니다' }[p] ?? '현 상태를 유지합니다'
    case 'hot': return p === 'reviewGoal' ? '운이 따른 호조라 시즌 목표를 다시 점검합니다' : '지금의 운영 방식을 유지합니다'
    case 'balance': return p === 'reinforce' ? `${SIDE_KO[r.arg!]} 보강을 검토합니다` : `${SIDE_KO[r.arg!]} 운용 방식을 손봅니다`
    case 'boost': return `${posKo(r.arg as Position)} 보강을 우선합니다`
    case 'generation': return r.state === 'on' ? '젊은 선수 기용을 늘립니다' : '젊은 구성을 이어 갑니다'
    case 'winNow': return '이번 시즌 전력 극대화에 투자합니다'
    case 'rebuild': return '장기 전력 확보에 무게를 둡니다'
    case 'tactics': return `${SIDE_KO[r.arg!]} 중심으로 전술을 조정합니다`
    case 'develop': return '유망주 육성과 기회를 늘립니다'
    case 'fatigue': return '휴식과 로테이션을 늘립니다'
    case 'injury': return '재활과 복귀 일정을 우선합니다'
    case 'finance': return p === 'tighten' ? '재정을 긴축합니다' : '영입 예산을 늘립니다'
  }
}
/** 분석팀 자료(구간·범주만) */
function data(id: AgendaId, r: Ruling): string {
  if (r.state === 'none') return CALM[id][r.note ?? ''] ?? '특이 사항 없음'
  switch (id) {
    case 'goal': return `예상 승률 구간: ${GOAL_KO[r.state]}`
    case 'slump': return `부진 원인 범주: ${CAUSE_KO[r.arg!]}`
    case 'hot': return `호조 지속성: ${r.arg === 'luck' ? '운이 큼' : '실력'}`
    case 'balance': return `약한 부문: ${SIDE_KO[r.arg!]}`
    case 'boost': return `가장 얇은 자리: ${posKo(r.arg as Position)}`
    case 'generation': return `연령 구조: ${r.state === 'on' ? '고령' : '젊음'}`
    case 'winNow': return '우승 가능성: 높은 구간'
    case 'rebuild': return '미래 경쟁력: 키워야 하는 구간'
    case 'tactics': return `전술별 기대효과: ${SIDE_KO[r.arg!]} 조정 필요`
    case 'develop': return '성장 추세: 육성 자원이 풍부'
    case 'fatigue': return '피로도: 높은 구간'
    case 'injury': return `부상자 비율: ${r.state === 'severe' ? '매우 높은 구간' : '높은 구간'}`
    case 'finance': return `재정 상태: ${r.state === 'tight' ? '예산 초과 근처' : '여유'}`
  }
}

/** 코치가 낸 의견의 방향(체력 관리·육성 방향 안건): 훈련 강도와 육성 철학이 드러난다 */
const COACH_LEAN: Partial<Record<AgendaId, Record<string, string>>> = {
  fatigue: { hard: '현재 강도를 유지하는 쪽', soft: '강도를 낮추는 쪽' },
  develop: { youth: '유망주 중심', veteran: '기존 선수 중심' },
}

/** 한 달 회의의 회의록. 13개 안건을 모두 심의한다: 해당 없는 안건도 결정(지금 방침을 이어 가는 까닭)·분석팀 자료·의견을 남긴다 */
export function minutesOf(rulings: Rulings): { lines: string[]; groups: NewsGroup[]; changed: number } {
  const changed = AGENDAS.filter(id => id !== 'goal' && rulings[id].state !== 'none').length
  const groups = AGENDAS.map(id => {
    const r = rulings[id], by = ROLES_OF(r.by)
    return { head: `${AGENDA_KO[id]}${r.state === 'none' ? ' (현 방침 유지)' : ''}`, lines: [`결정: ${BY_KO[r.by]} — ${result(id, r)}`, `분석팀 자료 · ${data(id, r)}`,
      ...(Object.keys(ROLE_KO) as Role[]).map(role => `${ROLE_KO[role]} · ${TOPIC[id][role]}${role === 'coach' && r.arg && COACH_LEAN[id]?.[r.arg] ? ` — ${COACH_LEAN[id]![r.arg]}` : ''}${by.includes(role) ? ' (결정)' : ''}`)] }
  })
  return { lines: [], groups, changed }
}

/** 내 구단의 회의록을 소식함(구단)에 올린다 */
export function postMinutes(world: World, rulings: Rulings, winter = false): void {
  const { lines, groups, changed } = minutesOf(rulings)
  const title = winter ? `${world.year}년 비시즌 구단수뇌부 회의 결과` : `${world.year}년 ${String(dateOfDay(world.dayIndex).month).padStart(2, '0')}월자 구단수뇌부 회의 결과`
  const summary = `${groups.length}개 안건을 심의했고 ${changed ? `${changed}개 안건에서 방침을 정했습니다` : '모든 안건에서 지금 방침을 이어 갑니다'}`
  addNews(world, `${title}: ${summary}`, 'club', false, { title, lines: [`${summary}${winter ? ' (지난 시즌 전체 기준)' : ''}`, ...lines], groups, open: true })
}

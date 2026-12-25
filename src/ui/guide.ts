import { RATING_MAX, RATING_MIN } from '../career/generate'
import { AUTO_REST_FATIGUE } from '../career/rules'

export type GuideVisual = 'ladder' | 'scale' | 'fatigue' | 'roles' | 'form' | 'entry'
type GuideSection = { title: string; lines: string[]; visual?: GuideVisual }

/** 온보딩 내용. 글은 짧게 두고 그림(visual)이 보충한다. 숫자는 규칙 상수에서 가져온다 */
export function guideSections(): GuideSection[] {
  return [
    { title: '게임 진행', visual: 'ladder', lines: [
      '선수 한 명으로 마이너에서 시작해 메이저리그를 노립니다.',
      '하루는 면담, 훈련, 경기 순입니다. 빠르게 넘기면 루틴대로 훈련합니다. 진행은 자동 저장됩니다.',
    ] },
    { title: '능력치와 종합', visual: 'scale', lines: [
      `능력치는 ${RATING_MIN}~${RATING_MAX}점이고 50이 메이저 평균입니다.`,
      '종합은 능력치의 가중 평균이라 더 낮게 나옵니다. 메이저 평균 52, 상위 10%는 56, 최고급은 60입니다.',
    ] },
    { title: '피로와 휴식', visual: 'fatigue', lines: [
      '경기와 훈련으로 쌓이고, 쉬면 풀립니다. 높을수록 능력이 떨어지고 감독이 쉬게 합니다. 누적 피로는 시즌 동안 몸이 닳은 정도로, 높을수록 피로가 덜 풀리고 다치기 쉽습니다.',
      `빠르게 넘길 때는 그날 쌓일 피로(훈련과 경기)를 더해 ${AUTO_REST_FATIGUE}에 닿으면 스스로 쉽니다. 경기에서 많이 뛴 날이 아니면 ${AUTO_REST_FATIGUE}을 넘지 않습니다.`,
    ] },
    { title: '역할과 육성 계획', visual: 'roles', lines: [
      '감독이 면담에서 내 역할과 육성 계획을 정합니다. 입단일에는 확인만 하면 됩니다.',
      '시즌 중간에 성적과 경쟁자를 보고 바뀔 수 있습니다.',
    ] },
    { title: '자신감', visual: 'form', lines: [
      '최근 성적에 따라 오르내립니다. 잘하면 오르고 못하면 내려갑니다. 보통(0)에서 위아래 5까지이며, 능력치에 그대로 더해집니다.',
      '부진할 때 쉬면 더 빨리 풀립니다.',
    ] },
    { title: '입단과 계약', visual: 'entry', lines: [
      '나이와 국적, 진출 경로에 따라 입단 방식이 정해집니다.',
      '입단 뒤의 계약, 연장, 이적 제안은 하루 일정과 이적시장에서 다룹니다.',
    ] },
  ]
}

import type { Screen } from './app'
import { h } from './dom'

/** 새 게임의 입단식 전에 보여 주는 화면 안내. 실제 화면을 띄워 놓고 아래 상자에서 설명한다 */
export const TOUR: { screen: Screen; title: string; lines: string[] }[] = [
  { screen: 'day', title: '하루', lines: [
    '게임을 진행하는 화면입니다. 왼쪽에 오늘 일정과 몸 상태, 가운데에 지금 할 일, 오른쪽에 주변 사람이 있습니다. 일정은 면담, 훈련, 경기 순으로 처리합니다.',
    '훈련을 정하고 오른쪽 위 버튼으로 진행합니다. 여러 날은 "넘기기"로 건너뛰고, 사람 이름을 누르면 그 사람의 말과 요청이 뜹니다.',
  ] },
  { screen: 'schedule', title: '일정', lines: [
    '월별 경기 달력입니다. 색칠한 칸은 홈, @는 원정, 테두리는 오늘입니다.',
    '날짜를 누르면 아래에 상세가 나옵니다. 월은 ◀▶로 바꿉니다.',
  ] },
  { screen: 'records', title: '개인 기록', lines: [
    '기록 탭에는 시즌 기록과 통산 기록이 쌓입니다(세부 지표는 분석 탭에서 봅니다). 첫날이라 아직 비어 있습니다.',
    '능력치 탭에는 능력치와 그 변화, 이력 탭에는 약력, 계약, 수상, 부상 이력이 있습니다.',
  ] },
  { screen: 'team', title: '팀 기록', lines: [
    '내 팀이 치른 경기의 타자·투수 기록지를 경기마다 봅니다. 올해 것만 남습니다.',
  ] },
  { screen: 'league', title: '순위', lines: [
    '팀 순위와 선수 순위를 레벨·리그별로 봅니다. 경기를 치르면 채워집니다.',
    '선수 이름을 누르면 간단한 정보 창이 뜹니다.',
  ] },
  { screen: 'roster', title: '선수단', lines: [
    '내 클럽과 40인 명단을 두 탭으로 봅니다. 번호, 국적, 종합, 연봉 등이 나옵니다.',
    '머리글을 누르면 정렬되고, 이름을 누르면 선수 정보 창이 뜹니다.',
  ] },
  { screen: 'market', title: '이적시장', lines: [
    'FA 시장과 구단 연봉을 탭으로 봅니다.',
  ] },
  { screen: 'agent', title: '에이전트', lines: [
    '내 계약과 계약 방침이 여기에 있습니다. 정규시즌에는 연장 계약을 요청할 수 있습니다.',
    '협상을 맡기면 진행 상황도 여기에 나옵니다.',
    '담당 에이전트와 수수료, 받는 효과도 확인합니다.',
  ] },
  { screen: 'analysis', title: '분석', lines: [
    '전력분석팀이 모은 내 경기 자료를 봅니다. 위쪽 탭에서 종합 성적, 운 변동성, 통합 경기력 분석, 성적 추세, 성적 일관성, 상대적 경쟁력을 고릅니다.',
    '타구의 질로 본 기대 성적과 실제 결과의 차이로 운을 가늠하고, 월별 흐름과 경기마다의 들쭉날쭉함을 봅니다. 경기를 치르면 자료가 쌓이니 첫날은 비어 있습니다.',
    '조회 탭에서는 영역·필터·그룹을 바꿔 가며 타석과 투구를 찾아보고, 복기에서는 지난 경기를 다시 살펴봅니다.',
  ] },
  { screen: 'inbox', title: '소식함', lines: [
    '이적시장과 MLB 소식이 모입니다. 새 소식이 있으면 메뉴에 숫자가 붙습니다.',
    '왼쪽 목록에서 고르면 오른쪽에 내용이 나옵니다.',
  ] },
  { screen: 'settings', title: '설정', lines: [
    '저장, 파일로 내보내기·불러오기, LLM(Gemini·Ollama) 설정을 합니다. 진행은 자동으로 저장됩니다.',
    '이 안내는 여기에서 다시 볼 수 있습니다.',
  ] },
]

export function tourBox(step: number, go: (step: number) => void, end: () => void): HTMLElement {
  const s = TOUR[step], last = step === TOUR.length - 1
  return h('aside', { className: 'tour', 'aria-live': 'polite' },
    h('p', { className: 'note' }, `화면 안내 ${step + 1} / ${TOUR.length}`),
    h('h3', {}, s.title),
    ...s.lines.map(t => h('p', {}, t)),
    h('div', { className: 'row' },
      step > 0 ? h('button', { onclick: () => go(step - 1) }, '이전') : null,
      h('button', { className: 'primary', onclick: () => (last ? end() : go(step + 1)) }, last ? '시작하기' : '다음'),
      last ? null : h('button', { onclick: end }, '건너뛰기')))
}

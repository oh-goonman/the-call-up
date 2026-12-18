import type { Screen } from './app'
import { h } from './dom'

/** 새 게임의 입단식 전에 보여 주는 화면 안내. 실제 화면을 띄워 놓고 아래 상자에서 설명한다 */
export const TOUR: { screen: Screen; title: string; lines: string[] }[] = [
  { screen: 'day', title: '하루', lines: [
    '게임을 진행하는 화면입니다. 왼쪽에서부터 오늘 일정을 하나씩 처리합니다: 면담, 훈련, 경기 순입니다.',
    '훈련을 고르고, 경기 결과를 보고, 다음 날로 넘어갑니다. 여러 날을 빠르게 넘길 수도 있습니다.',
  ] },
  { screen: 'schedule', title: '일정', lines: [
    '월별 경기 일정입니다. 지난 경기는 결과와 내 출전·기록이 함께 나옵니다.',
    '오늘 날짜 줄이 표시됩니다. 월은 위의 목록에서 바꿉니다.',
  ] },
  { screen: 'records', title: '기록', lines: [
    '내 시즌 기록, 세부 지표, 통산 기록이 쌓이는 곳입니다. 첫날이라 아직 비어 있습니다.',
    '아래에는 수상, 부상 이력, 능력치와 그 변화가 있습니다.',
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
    '내 계약, FA 시장, 구단 연봉을 탭으로 봅니다.',
    '정규시즌에는 내 계약 탭에서 구단에 연장 계약을 요청할 수 있습니다.',
  ] },
  { screen: 'agent', title: '에이전트', lines: [
    '에이전트의 계약 방침을 정합니다. 협상을 맡기면 진행 상황이 여기에 나옵니다.',
    '담당 에이전트와 수수료, 받는 효과도 확인합니다.',
  ] },
  { screen: 'inbox', title: '소식함', lines: [
    '내 선수, 이적시장, 구단 관련 소식이 모입니다. 새 소식이 있으면 메뉴에 숫자가 붙습니다.',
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

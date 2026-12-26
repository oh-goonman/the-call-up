import { MY_POS_FAR, MY_POS_SPLIT } from '../career/generate'
import { POSTING_MIN_AGE } from '../career/rules'
import { ELIGIBLE_SKILL } from '../sim/types'
import { h } from './dom'

/**
 * 선수 생성 안내. 화면 안내처럼 단계마다 짚어 주되, 화면을 막지 않고 고르면서 읽을 수 있다. 닫으면 '안내' 버튼으로 다시 연다.
 * 화면의 설명 문구 대신 여기에 적는다.
 */
export const CREATE_GUIDE: { title: string; lines: string[] }[] = [
  { title: '기본 정보', lines: [
    '이름, 국적, 나이, 키, 몸무게를 정합니다. 나이가 시작 레벨을 정합니다: 18세 이하 루키, 19~20세 싱글A, 21~22세 하이A, 그 위는 더블A에서 시작합니다.',
    `일본·한국·대만·멕시코 국적은 포스팅으로 미국에 올 수 있습니다(${POSTING_MIN_AGE}세 이상). 자국 프로를 거친 만큼 능력치가 높고, 메이저나 트리플A 제안을 받습니다.`,
    '체격은 능력치 경향에 조금 반영됩니다. 야수는 몸이 무거울수록 파워가, 가벼울수록 주력이 오르고, 투수는 키가 클수록 구속이, 작을수록 제구가 오릅니다.',
  ] },
  { title: '포지션·스타일', lines: [
    `포지션은 야구장 그림에서 고릅니다(처음에는 아무것도 고르지 않은 상태). 처음 누른 자리가 주 포지션이고, 수비 위치를 두 개까지 더 눌러 함께 맡을 수 있습니다. 다시 누르면 뺍니다.`,
    `여럿 고를수록 숙련도를 나눠 가집니다. 하나면 ${MY_POS_SPLIT[1][0]}, 둘이면 주 ${MY_POS_SPLIT[2][0]}, 셋이면 주 ${MY_POS_SPLIT[3][0]}입니다. 추가한 자리가 주 포지션과 같은 묶음(포수·내야·외야)이면 ${MY_POS_SPLIT[2][1]}·${MY_POS_SPLIT[3][1]}을 받아 바로 나설 수 있고, 다른 묶음이면 ${MY_POS_FAR[2]}·${MY_POS_FAR[3]}이라 출전 기준(${ELIGIBLE_SKILL}) 아래여서 훈련으로 올려야 합니다. 그림의 숫자가 그 자리를 넣었을 때의 숙련도입니다.`,
    '투수는 마운드를 누르며 다른 포지션과 함께 고를 수 없습니다. 투수를 고르면 투구폼과 구종을 정합니다. 구종 바퀴에서 5축 규칙(개수, 패스트볼 계열, 주무기)에 맞게 고르면 숙련도가 나뉩니다. 지명타자는 그림 옆 버튼으로 주 포지션으로만 고릅니다.',
    '스타일은 능력치 배분과 경기 운영 성향을 바꿉니다. 각 항목을 고르면 설명이 함께 보입니다. 육성 지망은 감독이 첫 면담에서 받아들이거나 다른 길을 권합니다.',
  ] },
  { title: '능력치', lines: [
    '고른 나이대의 평균을 중심으로 능력치가 정해지고, 스타일과 체격이 그 위에 더해집니다. 다시 뽑아도 평균에서 크게 벗어나지 않습니다.',
    '시작 레벨과 예상 입단 방식(드래프트, 국제 계약, 마이너 계약, 포스팅)이 위에 나옵니다. 포지션 숙련도나 구종 숙련도도 여기서 확인합니다.',
  ] },
  { title: '확인·입단 제안', lines: [
    '내 선수를 마지막으로 확인하고, 입단 제안이 있으면 구단을 고릅니다. 구단마다 계약 조건, 메이저 전력 순위, 타선·투수진 종합이 다르고, 경쟁 강도 칩이 내 주 포지션 자리를 놓고 얼마나 다툴지 보여 줍니다.',
    '고른 구단의 색으로 화면이 바뀝니다. "이 선수로 시작"을 누르면 리그를 만들고 입단식으로 넘어갑니다.',
  ] },
]

/** 지금 단계의 안내 상자. 닫기를 누르면 onClose */
export function createGuideBox(step: number, onClose: () => void): HTMLElement {
  const g = CREATE_GUIDE[Math.min(step, CREATE_GUIDE.length - 1)]
  return h('aside', { className: 'tour create-guide', 'aria-live': 'polite' },
    h('p', { className: 'note' }, `선수 만들기 안내 ${step + 1} / ${CREATE_GUIDE.length}`),
    h('h3', {}, g.title),
    ...g.lines.map(t => h('p', {}, t)),
    h('div', { className: 'row' }, h('button', { type: 'button', onclick: onClose }, '안내 닫기')))
}

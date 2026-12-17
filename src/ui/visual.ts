import { LEVEL_MEAN } from '../career/generate'
import { DRAFT_AGE, INTL_AGE, POSTING_MEAN, POSTING_MIN_AGE, REST } from '../career/rules'
import { LEVEL_NAME_KO, LEVELS, NATIONALITY_KO, type Level, type Nationality } from '../data/teams'
import { keysOf } from '../util'
import { h } from './dom'
import type { GuideVisual } from './guide'

const name = (l: Level) => LEVEL_NAME_KO[l as 'ROK'] ?? '메이저'
type Zone = { from: number; to: number; cls: string }
type Mark = { at: number; label: string; up?: boolean }

/** 가로 눈금자: 구간 색칠과 눈금 표시. 위치는 min~max 안의 비율로 놓는다 */
function meter(min: number, max: number, zones: Zone[], marks: Mark[]): HTMLElement {
  const at = (x: number) => `${((x - min) / (max - min)) * 100}%`
  // 양 끝 눈금의 글자는 상자 밖으로 나가지 않게 안쪽으로 붙인다
  const side = (x: number) => ((x - min) / (max - min) >= 0.85 ? 'end' : (x - min) / (max - min) <= 0.15 ? 'start' : '')
  return h('div', { className: 'meter' },
    h('div', { className: 'zones' }, ...zones.map(z => h('i', { className: z.cls, style: `left:${at(z.from)};width:${((z.to - z.from) / (max - min)) * 100}%` }))),
    ...marks.map(m => h('b', { className: `mark ${m.up ? 'up' : ''} ${side(m.at)}`.trim(), style: `left:${at(m.at)}` }, h('span', {}, m.label))))
}
const chain = (items: [string, boolean?][]) => h('div', { className: 'chain' },
  ...items.flatMap(([t, on], i) => [i ? h('span', { className: 'arrow' }, '→') : null, h('span', { className: on ? 'step on' : 'step' }, t)]))
const cards = (items: [string, string][]) => h('div', { className: 'cards' }, ...items.map(([t, d]) => h('div', {}, h('strong', {}, t), h('span', {}, d))))

export function guideVisual(kind: GuideVisual): HTMLElement {
  const vis = (...c: HTMLElement[]) => h('div', { className: 'vis' }, ...c)
  switch (kind) {
    case 'ladder': return vis(
      chain(LEVELS.map(l => [name(l), l === 'MLB'] as [string, boolean])),
      chain([['아침 면담'], ['훈련 선택'], ['경기'], ['저녁 결과']]))
    case 'scale': return vis(
      meter(20, 80, [{ from: 20, to: 50, cls: 'z-gray' }, { from: 50, to: 60, cls: 'z-warn' }, { from: 60, to: 80, cls: 'z-ok' }],
        [{ at: 50, label: '50 메이저 평균' }, { at: 60, label: '60 다섯 명 중 한 명', up: true }, { at: 70, label: '70 정상급' }, { at: 80, label: '80 최고' , up: true }]),
      h('div', { className: 'bars' }, ...LEVELS.map(l => h('div', { className: l === 'MLB' ? 'on' : '' }, h('span', {}, `${name(l)} 종합`),
        h('i', { style: `width:${(LEVEL_MEAN[l] / 60) * 100}%` }), h('span', {}, String(LEVEL_MEAN[l]))))))
    case 'fatigue': return vis(
      meter(0, 100, [{ from: 0, to: 50, cls: 'z-ok' }, { from: 50, to: 80, cls: 'z-warn' }, { from: 80, to: 100, cls: 'z-bad' }],
        [{ at: 50, label: '50 능력 하락' }, { at: REST.from, label: `${REST.from} 감독이 쉬게 함`, up: true }, { at: 80, label: '80 메디컬 면담' }, { at: 90, label: '90 반드시 휴식', up: true }]),
      h('p', { className: 'note' }, `포수는 ${REST.catcher}, 전력 핵심인 내 선수는 ${REST.core}부터 쉽니다.`))
    case 'roles': return vis(
      cards([['전력 핵심', '선발 보장'], ['즉시전력감', '선발 경쟁에 가산점'], ['유망주', '성적과 무관한 선발 기회'], ['백업 요원', '벤치에서 시작']]),
      chain([['실전 투입'], ['장기 육성'], ['진로 재설계'], ['재정비']]))
    case 'form': return vis(
      meter(-5, 5, [{ from: -5, to: -2, cls: 'z-bad' }, { from: -2, to: 2, cls: 'z-gray' }, { from: 2, to: 5, cls: 'z-ok' }],
        [{ at: -5, label: '-5 깊은 부진' }, { at: 0, label: '보통', up: true }, { at: 5, label: '+5 최상' }]),
      h('p', { className: 'note' }, '최상과 깊은 부진은 타율 약 ±0.016 차이입니다.'))
    case 'entry': return vis(cards([
      ['드래프트', `미국·캐나다·푸에르토리코 ${DRAFT_AGE.join('~')}세. 약한 팀부터 지명, 구단은 못 고름`],
      ['국제 계약', `그 밖의 나라 ${INTL_AGE.join('~')}세. 제안 세 곳 중 선택`],
      ['포스팅', `${keysOf(POSTING_MEAN as Record<Nationality, number>).map(n => NATIONALITY_KO[n]).join('·')} ${POSTING_MIN_AGE}세 이상이 고르는 길. 메이저나 트리플A 계약`],
      ['마이너 계약', '그 밖. 제안 세 곳 중 선택']]))
  }
}

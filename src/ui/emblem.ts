import type { LeagueKey } from '../career/fall-leagues'
import { leagueById } from '../data/leagues'
import { FLAG_CODE, type Nationality } from '../data/teams'
import { h } from './dom'

/** 자체 제작 엠블럼(구단 색 + 약자). 실제 구단 로고는 상표라 쓰지 않는다. 흰 글자가 읽히는 진한 색만. */
export const TEAM_COLOR: Record<string, string> = {
  BAL: '#c2410c', BOS: '#0c2340', NYY: '#0c2340', TB: '#092c5c', TOR: '#134a8e',
  CWS: '#27251f', CLE: '#00385d', DET: '#0c2340', KC: '#004687', MIN: '#002b5c',
  ATH: '#003831', HOU: '#002d62', LAA: '#ba0021', SEA: '#0c2c56', TEX: '#003278',
  ATL: '#13274f', MIA: '#000000', NYM: '#002d72', PHI: '#e81828', WSH: '#ab0003',
  CHC: '#0e3386', CIN: '#c6011f', MIL: '#12284b', PIT: '#27251f', STL: '#c41e3a',
  ARI: '#a71930', COL: '#333366', LAD: '#005a9c', SD: '#2f241d', SF: '#b4400c',
}
/** 사이드바의 선택 막대와 구분선에 쓰는 구단 보조 색 */
export const TEAM_ACCENT: Record<string, string> = {
  BAL: '#000000', BOS: '#bd3039', NYY: '#c4ced4', TB: '#8fbce6', TOR: '#e8291c',
  CWS: '#c4ced4', CLE: '#e50022', DET: '#fa4616', KC: '#bd9b60', MIN: '#cfab7a',
  ATH: '#efb21e', HOU: '#eb6e1f', LAA: '#c4ced4', SEA: '#c4ced4', TEX: '#c0111f',
  ATL: '#eaaa00', MIA: '#00a3e0', NYM: '#ff5910', PHI: '#002d72', WSH: '#14225a',
  CHC: '#cc3433', CIN: '#000000', MIL: '#ffc52f', PIT: '#fdb827', STL: '#fedb00',
  ARI: '#30ced8', COL: '#c4ced4', LAD: '#a5acaf', SD: '#ffc425', SF: '#27251f',
}

/** 가을·겨울 리그 팀의 색(팀 순서). 흰 글씨가 읽히는 짙은 색이다 */
export const FALL_COLOR: Record<LeagueKey, string[]> = {
  afl: ['#4b2e83', '#d2561d', '#00796b', '#00505a', '#a6192e', '#2e7d32'],
  dom: ['#00338d', '#8a6d00', '#7a1530', '#166534', '#8b1e2d', '#b91c1c'],
  ven: ['#c2410c', '#b91c1c', '#9a3412', '#1d3a8a', '#0f2a5f', '#0f766e', '#1e40af', '#92400e'],
}

export const NATION_COLOR: Record<Nationality, string> = {
  USA: '#0a3161', DOM: '#002d62', VEN: '#7a1530', CUB: '#002a8f', MEX: '#006341', PUR: '#b91c1c',
  CAN: '#c8102e', PAN: '#005293', COL: '#5c4400', KOR: '#0047a0', JPN: '#9e1b32', TPE: '#000095',
  NED: '#ae1c28', ITA: '#006341', ISR: '#0038b8', GBR: '#012169', CZE: '#11457e', AUS: '#00573f', BRA: '#006b3f', NCA: '#0061a8', ESP: '#aa151b', CHN: '#b91c1c',
}
export const flagUrl = (nation: Nationality): string => `https://flagcdn.com/${FLAG_CODE[nation]}.svg`

/** 대표팀은 국기를 쓴다. 구단 로고처럼 받아 오고, 못 받으면 나라 색 약자 엠블럼으로 바꾼다. */
export function nationEmblem(nation: Nationality): HTMLElement {
  const fallback = () => h('span', { className: 'emblem', style: `background: ${NATION_COLOR[nation]}`, 'aria-hidden': 'true' }, nation)
  const img = h('img', { className: 'logo flag', src: flagUrl(nation), alt: '', referrerPolicy: 'no-referrer', onerror: () => img.replaceWith(fallback()) })
  return img
}

/** MLB가 쓰는 구단 번호. 로고는 저장소에 넣지 않고 공식 이미지 서버에서 불러온다(개인용). */
export const LOGO_ID: Record<string, number> = {
  BAL: 110, BOS: 111, NYY: 147, TB: 139, TOR: 141, CWS: 145, CLE: 114, DET: 116, KC: 118, MIN: 142,
  ATH: 133, HOU: 117, LAA: 108, SEA: 136, TEX: 140, ATL: 144, MIA: 146, NYM: 121, PHI: 143, WSH: 120,
  CHC: 112, CIN: 113, MIL: 158, PIT: 134, STL: 138, ARI: 109, COL: 115, LAD: 119, SD: 135, SF: 137,
}
const logoUrl = (teamId: string): string => `https://www.mlbstatic.com/team-logos/${LOGO_ID[teamId]}.svg`

const badge = (teamId: string): HTMLElement =>
  h('span', { className: 'emblem', style: `background: ${TEAM_COLOR[teamId]}`, 'aria-hidden': 'true' }, teamId)

/** 리그 전체 소식의 프로필. 구단 로고처럼 받아 오고, 못 받으면 글자로 바꾼다. */
export function leagueAvatar(): HTMLElement {
  const fallback = () => h('span', { className: 'avatar', 'aria-hidden': 'true' }, 'MLB')
  const img = h('img', { className: 'avatar league', src: 'https://www.mlbstatic.com/team-logos/league-on-light/1.svg', alt: '', referrerPolicy: 'no-referrer',
    onerror: () => img.replaceWith(fallback()) })
  return img
}

/** 가을·겨울 리그 팀도 같은 이미지 서버의 번호를 쓴다. 순서는 LEAGUES의 팀 순서와 같다. */
const FALL_LOGO: Record<LeagueKey, [id: number, abbr: string, color: string, white?: true][]> = {
  afl: [[454, 'GDD', '#b45309'], [555, 'MSS', '#9e1b32'], [490, 'PEJ', '#3f3f46'], [527, 'SRR', '#005c5c'], [544, 'SCO', '#ab0003'], [542, 'SUR', '#166534']],
  dom: [[672, 'LIC', '#00338d'], [667, 'AGU', '#8a6d00'], [668, 'TOR', '#7a1530'], [669, 'EST', '#166534'], [670, 'GIG', '#8b1e2d'], [671, 'ESC', '#b91c1c']],
  ven: [[692, 'ZUL', '#c2410c'], [693, 'LAR', '#b91c1c'], [694, 'ORI', '#9a3412', true], [695, 'CAR', '#1d3a8a'], [696, 'MAG', '#0f2a5f'], [697, 'MAR', '#0f766e'], [698, 'LAG', '#1e40af'], [699, 'ARA', '#92400e', true]],
}
export function aflEmblem(team: number, key: LeagueKey = 'afl'): HTMLElement {
  const [id, abbr, color, white] = FALL_LOGO[key][team]
  const fallback = () => h('span', { className: 'emblem', style: `background: ${color}`, 'aria-hidden': 'true' }, abbr)
  const img = h('img', { className: 'logo', ...(white && { style: `background: ${color}; border-radius: 50%` }), src: `https://www.mlbstatic.com/team-logos/${id}.svg`, alt: '', referrerPolicy: 'no-referrer', onerror: () => img.replaceWith(fallback()) })
  return img
}

/** 옆에 팀 이름이 있으므로 화면 읽기에서는 건너뛴다. 오프라인처럼 로고를 못 받으면 약자 엠블럼으로 바꾼다. */
export function emblem(teamId: string): HTMLElement {
  const img = h('img', { className: 'logo', src: logoUrl(teamId), alt: '', referrerPolicy: 'no-referrer', onerror: () => img.replaceWith(badge(teamId)) })
  return img
}

export const withEmblem = (teamId: string, text: string): HTMLElement => h('span', {}, emblem(teamId), text)

/** 메이저 밖 리그의 엠블럼: 리그 색 약자 배지(실제 리그 로고는 상표라 쓰지 않는다) */
export function leagueEmblem(id: string): HTMLElement {
  const l = leagueById(id)
  return h('span', { className: 'emblem league', style: `background: ${l?.color ?? '#333'}`, 'aria-hidden': 'true' }, l?.short ?? id.toUpperCase())
}

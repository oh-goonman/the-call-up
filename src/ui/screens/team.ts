/** 기록 화면의 팀 기록 탭: 올해 내 팀 경기를 골라 양 팀 타자·투수 기록지를 본다 */
import type { BoxBatter, BoxPitcher, BoxSide, GameBox } from '../../career/box'
import { formatDate } from '../format'
import type { Ctx } from '../app'
import { h } from '../dom'
import { dropdown } from '../dropdown'
import { tabBar } from '../shell'

// 화면을 다시 그려도 고른 경기와 팀이 남는다. null은 가장 최근 경기·내 팀
let picked: string | null = null, team: BoxSide | null = null

const keyOf = (g: GameBox, i: number) => `${g.year}-${i}`
const other = (s: BoxSide): BoxSide => (s === 'home' ? 'away' : 'home')

function label(g: GameBox): string {
  const mine = g.runs[g.side], theirs = g.runs[other(g.side)]
  const result = g.tag?.includes('중단') ? '중단' : mine > theirs ? '승' : mine < theirs ? '패' : '무'
  return `${g.date ?? formatDate(g.day)} ${g.side === 'home' ? '홈' : '원정'} vs ${g.teams[other(g.side)]} ${mine}:${theirs} ${result}${g.tag ? ` · ${g.tag}` : ''}`
}

const nameCell = (mine: true | undefined, name: string) => (mine ? h('b', {}, name) : h('span', {}, name))
const sum = (rows: { line: number[] }[], i: number) => rows.reduce((n, r) => n + r.line[i], 0)
/** 아웃 수를 이닝으로: 10 → 3 ⅓ */
const inningsText = (outs: number) => [Math.floor(outs / 3) || (outs % 3 ? '' : 0), ['', '⅓', '⅔'][outs % 3]].filter(x => x !== '').join(' ')

/** split: 오른쪽 묶음이 시작하는 칸(선을 긋는다) */
function sheet(head: string[], rows: (string | number | Node)[][], split: number, className = 'box'): HTMLElement {
  const cells = (tag: 'td' | 'th', row: (string | number | Node)[]) => row.map((c, i) => h(tag, i === split ? { className: 'split' } : {}, c instanceof Node ? c : String(c)))
  return h('div', { className: 'scroll' }, h('table', { className },
    h('thead', {}, h('tr', {}, ...cells('th', head))),
    h('tbody', {}, ...rows.map(r => h('tr', {}, ...cells('td', r))))))
}

function batterSheet(rows: BoxBatter[], innings: number): HTMLElement {
  const count = Math.max(9, innings), stats = ['타수', '득점', '안타', '타점', '홈런', '볼넷', '삼진', '도루', '타율']
  const inning = (b: BoxBatter, n: number) => b.pa.filter(p => p[0] === n).map(p => p[1]).join('\n') // 타자 일순한 이닝은 두 줄
  const numbers = Array.from({ length: count }, (_, i) => i + 1)
  return sheet(['타자', ...stats, ...numbers.map(String)], [
    ...rows.map(b => [h('span', { className: 'who' }, h('i', { className: b.sub ? 'sub' : '' }, b.sub ? '↑' : String(b.slot)), nameCell(b.mine, b.name), h('small', {}, b.pos)),
      ...b.line, b.avg, ...numbers.map(n => inning(b, n))]),
    ['합계', ...Array.from({ length: 8 }, (_, i) => sum(rows, i)), '', ...numbers.map(() => '')],
  ], stats.length + 1, 'box bat')
}

const MARK_CLASS = { 승: 'win', 패: 'loss', 세: 'save', 홀: 'hold' } as const

function pitcherSheet(rows: BoxPitcher[]): HTMLElement {
  const cells = (l: number[]) => [inningsText(l[0]), `${l[1]}(${l[2]})`, ...l.slice(3)]
  const total = Array.from({ length: 9 }, (_, i) => sum(rows, i))
  return sheet(['투수', '이닝', '피안타(피홈런)', '실점', '자책', '4사구', '삼진', '타자', '투구수', '평균자책', 'WHIP'], [
    ...rows.map(p => [h('span', { className: 'who' }, nameCell(p.mine, p.name), p.mark ? h('em', { className: MARK_CLASS[p.mark] }, p.mark) : ''), ...cells(p.line), p.era, p.whip]),
    ['합계', ...cells(total), '', ''],
  ], 9)
}

export function teamPane(ctx: Ctx): HTMLElement[] {
  const w = ctx.world!, games = (w.boxes ?? []).filter(g => g.year === w.year)
  if (!games.length) return [h('p', { className: 'note' }, '올해 치른 경기의 기록지가 아직 없습니다. 경기를 치르면 여기에 쌓입니다.')]
  const found = games.findIndex((g, i) => keyOf(g, i) === picked), at = found < 0 ? games.length - 1 : found, g = games[at], side = team ?? g.side
  const pick = (i: number) => { picked = i === games.length - 1 ? null : keyOf(games[i], i); team = null; ctx.refresh() }
  const step = (text: string, i: number) => h('button', { type: 'button', disabled: i < 0 || i >= games.length, onclick: () => pick(i) }, text)
  const choices = games.map((x, i) => ({ value: keyOf(x, i), label: label(x) })).reverse()
  const bar = tabBar((['away', 'home'] as const).map(s => [s, `${g.teams[s]} ${g.runs[s]}`] as const), side, s => { team = s; ctx.refresh() })
  return [
    h('div', { className: 'row' }, step('◀ 이전', at - 1), dropdown('경기', choices, keyOf(g, at), v => pick(choices.length - 1 - choices.findIndex(c => c.value === v))), step('다음 ▶', at + 1)),
    bar,
    batterSheet(g.bat[side], g.innings),
    pitcherSheet(g.pit[side]),
  ]
}

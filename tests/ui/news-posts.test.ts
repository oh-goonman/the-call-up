import { expect, test } from 'vitest'
import { announceAllStars, announceAwards, computeAwards } from '../../src/career/awards'
import { dealText, postByClub, postMoves, snapMlb } from '../../src/career/news'
import { opinionOf } from '../../src/career/opinion'
import { clubKey, emptyBat, emptyPitch } from '../../src/career/world'
import { teamDisplayName } from '../../src/data/teams'
import { authorOf, bodyOf, newsWhen, playerInfo, splitNames } from '../../src/ui/format'
import { newWorld } from '../career/fixtures'

const other = (w: ReturnType<typeof newWorld>) => (w.me.teamId === 'NYY' ? 'LAD' : 'NYY')

test('구단별 글: 내 구단이 맨 위(없으면 해당 없음), 나머지는 뒤에', () => {
  const w = newWorld(1)
  const [a] = w.clubs[clubKey(other(w), 'MLB')]
  postByClub(w, '시험', [{ id: a, teamId: other(w), text: '가' }])
  const n = w.news.at(-1)!
  expect(n.kind).toBe('office')
  expect(n.groups).toEqual([{ head: teamDisplayName(w.me.teamId, 'MLB'), lines: ['해당 없음'] }, { head: teamDisplayName(other(w), 'MLB'), lines: ['가'] }])
  expect(n.refs).toEqual({ [w.players[a].name]: a })
  postByClub(w, '빈 목록', [])
  expect(w.news.at(-1)).toBe(n) // 내용이 없으면 글을 올리지 않는다
})

test('콜업/강등: 같은 구단의 AAA↔메이저 이동만 하루 한 글로', () => {
  const w = newWorld(1)
  const t = other(w), mlb = w.clubs[clubKey(t, 'MLB')], aaa = w.clubs[clubKey(t, 'AAA')]
  const before = snapMlb(w)
  const down = mlb.pop()!, up = aaa.pop()!
  aaa.push(down); mlb.push(up)
  // 다른 구단으로 옮긴 선수는 콜업이 아니다
  const u = w.clubs[clubKey(other(w) === 'NYY' ? 'BOS' : 'NYY', 'MLB')]
  u.push(mlb.splice(0, 1)[0])
  postMoves(w, before)
  const n = w.news.at(-1)!
  expect(n.title).toMatch(/자 메이저리그 콜업\/강등$/)
  const lines = n.groups!.flatMap(g => g.lines)
  expect(lines).toEqual(['해당 없음', expect.stringContaining('콜업'), expect.stringContaining('강등')])
})

test('시상식은 날짜별로 따로: 0주 일요일 장갑·슬러거, 1주 월 신인왕, 수 구원·사이영, 목 MVP', () => {
  const w = newWorld(1)
  computeAwards(w)
  w.phase = 'offseason'; w.offseasonWeek = 0
  const start = w.news.length
  announceAwards(w, 0)
  expect(w.news.slice(start).map(n => [n.title, n.weekday])).toEqual([[`${w.year}시즌 골드글러브 시상 결과`, 0], [`${w.year}시즌 실버슬러거 시상 결과`, 0]])
  w.offseasonWeek = 1
  const s1 = w.news.length
  announceAwards(w, 1)
  expect(w.news.slice(s1).map(n => [n.title, n.weekday, n.week])).toEqual([
    [`${w.year}시즌 신인왕 시상 결과`, 1, 1], [`${w.year}시즌 올해의 구원투수 시상 결과`, 3, 1], [`${w.year}시즌 사이영상 시상 결과`, 3, 1], [`${w.year}시즌 MVP 시상 결과`, 4, 1],
  ])
  expect(newsWhen(w.news.at(-1)!)).toBe(`${w.year}년 11월 2주 목요일`)
})

test('내 수상 소식은 시상 날짜에 나온다', () => {
  const w = newWorld(1)
  computeAwards(w)
  w.lastAwards![0].mvp = w.me.playerId
  const mine = () => w.news.filter(n => n.kind === 'mine' && n.text.includes('수상'))
  announceAwards(w, 0)
  expect(mine()).toHaveLength(0)
  announceAwards(w, 1)
  expect(mine().map(n => [n.weekday, n.turning])).toEqual([[4, true]])
})

test('올스타 명단: 내 구단 칸이 맨 위, 선발·투수·후보 구분', () => {
  const w = newWorld(1)
  announceAllStars(w)
  const n = w.news.at(-1)!
  expect(n.title).toBe('올스타전 선정 명단')
  expect(n.groups![0].head).toBe(teamDisplayName(w.me.teamId, 'MLB'))
  const lines = n.groups!.flatMap(g => g.lines)
  expect(lines.some(l => /^AL (포수|내야수|외야수|지명타자): /.test(l))).toBe(true)
  expect(lines.some(l => /^NL 투수: /.test(l))).toBe(true)
  expect(w.allStars!.AL.length).toBeGreaterThan(10)
})

test('선수 이름 링크: 긴 이름부터 나누고, 정보 창은 기록이 없으면 그렇게 말한다', () => {
  expect(splitNames('가나 ↔ 가', { 가: 'a', 가나: 'b' })).toEqual([{ name: '가나', id: 'b' }, ' ↔ ', { name: '가', id: 'a' }])
  expect(splitNames('이름 없음')).toEqual(['이름 없음'])
  const w = newWorld(1)
  const id = w.clubs[clubKey(other(w), 'MLB')].find(x => w.players[x].position === 'P')!
  const info = playerInfo(w, id)!
  expect(info.rows.map(r => r[0])).toEqual(['등번호', '포지션', '나이', '국적', '소속', '계약', '서비스', '최근 성적', '상태'])
  expect(info.rows.find(r => r[0] === '최근 성적')![1]).toBe('기록 없음')
  w.lastStats = { [id]: { ...(w.stats[id] ?? { g: 3, gs: 3, bat: w.players[id] && ({} as never), pitch: { outs: 9, h: 1, r: 0, bb: 0, k: 5, hr: 0, hbp: 0 } as never, field: 0 }) } }
  expect(playerInfo(w, id)!.rows.find(r => r[0] === '최근 성적')![1]).toMatch(new RegExp(`^${w.year - 1}년 3경기`))
  expect(playerInfo(w, 'nobody')).toBeNull()
})

test('계약 소식 문구: 기간·총액·연평균과 조항 두 개까지', () => {
  expect(dealText(5, { salaryK: 20000 })).toBe('5년 총 1억 달러, 연평균 2000만 달러')
  expect(dealText(1, { salaryK: 800 })).toBe('1년 총 80만 달러, 연평균 80만 달러')
  expect(dealText(3, { salaryK: 1000, noTrade: true, option: { by: 'club', salaryK: 1200 }, deferPct: 10 })).toBe('3년 총 300만 달러, 연평균 100만 달러, 트레이드 거부권·구단 옵션')
})

test('기자·분석팀 대사: 신뢰도·인기도·자료량 등 어떤 상황에서도 하나로 고정이다', () => {
  const w = newWorld(1)
  const media = (trust: number, pop: number) => { w.me.popularity = pop; w.npcs[`${w.me.teamId}:media`] = { name: '기자', trust, memory: [] }; return opinionOf(w, 'media') }
  expect(new Set([media(10, 10), media(90, 10), media(50, 90), media(50, 10)]).size).toBe(1)
  const analyst = (trust: number, rows: number) => { w.npcs[`${w.me.teamId}:analyst`] = { name: '분석', trust, memory: [] }; w.me.scout = { rows: Array(rows).fill({}) } as never; return opinionOf(w, 'analyst') }
  expect(new Set([analyst(10, 0), analyst(90, 0), analyst(50, 500)]).size).toBe(1)
  expect(opinionOf(w, 'analyst')).toBe('필요하실 때 말씀해 주세요. 자료는 준비돼 있습니다.')
  expect(media(50, 50)).toContain('팬')
})

test('카드 글쓴이와 본문', () => {
  const w = newWorld(1)
  const base = { year: w.year, dayIndex: 0 }
  expect(authorOf(w, { ...base, text: 'x', kind: 'office' }).handle).toBe('@mlb_office')
  expect(authorOf(w, { ...base, text: 'x', kind: 'transfer' }).name).toBe('이적 속보')
  const med = authorOf(w, { ...base, text: 'x', kind: 'mine', from: 'medical', by: { name: '박닥터', team: 'NYY' } })
  expect(med).toEqual({ name: '메디컬 박닥터', handle: '@nyy_med', avatar: 'letter' })
  expect(authorOf(w, { ...base, text: 'x', turning: true }).avatar).toBe('team')
  expect(bodyOf({ ...base, text: 'FA 계약: 팀 — 선수', kind: 'transfer', tag: 'FA 계약' })).toBe('팀 — 선수')
  expect(bodyOf({ ...base, text: '룰5 지명 영입: 선수', kind: 'transfer', tag: '룰5 지명' })).toBe('영입: 선수')
})

test('대회·AFL 결과는 MLB 탭(office)에도 남고, 내 결과는 약력에 남는다', async () => {
  const { concludeIntl } = await import('../../src/career/intl/offseason')
  const { createTournament } = await import('../../src/career/intl/tournament')
  const { officeItems, careerLog } = await import('../../src/ui/format')
  const w = newWorld(1)
  w.phase = 'offseason'
  createTournament(w, 'premier12')
  w.intl!.stage = 'play'
  w.intl!.rosters[w.players[w.me.playerId].nationality] = [...(w.intl!.rosters[w.players[w.me.playerId].nationality] ?? []), w.me.playerId]
  concludeIntl(w)
  expect(officeItems(w).some(n => /^프리미어12 우승: /.test(n.text))).toBe(true)
  expect(careerLog(w).some(n => /^\d{4} 프리미어12 (우승|준우승|4강|8강|조별 리그 탈락)$/.test(n.text))).toBe(true)
})

test('시즌 끝 로스터 축소(AAA로 복귀)도 콜업/강등 글에 들어간다', () => {
  const w = newWorld(1)
  const t = other(w), mlb = w.clubs[clubKey(t, 'MLB')], aaa = w.clubs[clubKey(t, 'AAA')]
  const before = snapMlb(w)
  aaa.push(mlb.pop()!)
  postMoves(w, before)
  expect(w.news.at(-1)!.groups!.flatMap(g => g.lines).some(l => l.startsWith('강등: '))).toBe(true)
})

test('선수 정보의 최근 성적: 투수는 승·패·세이브·홀드·평균자책점·WHIP, 타자는 타율·타점·출루율·장타율·홈런·도루', () => {
  const w = newWorld(1), ids = w.clubs[clubKey(other(w), 'MLB')]
  const pid = ids.find(x => w.players[x].position === 'P')!, bid = ids.find(x => w.players[x].position !== 'P')!
  const record = (id: string) => playerInfo(w, id)!.rows.find(r => r[0] === '최근 성적')![1]
  const stat = () => ({ g: 20, gs: 0, bat: emptyBat(), pitch: emptyPitch(), field: 0 })
  w.stats[pid] = stat(); Object.assign(w.stats[pid].pitch, { w: 3, l: 2, sv: 1, hld: 4, outs: 90, h: 24, bb: 6, r: 10 })
  w.stats[bid] = stat(); Object.assign(w.stats[bid].bat, { pa: 45, ab: 40, h: 12, d: 2, hr: 3, rbi: 9, sb: 5, bb: 5 })
  expect(record(pid)).toBe(`${w.year}년 20경기 · 3승 · 2패 · 1세이브 · 4홀드 · 평균자책점 3.00 · WHIP 1.00`)
  expect(record(bid)).toBe(`${w.year}년 20경기 · 타율 .300 · 타점 9 · 출루율 .378 · 장타율 .575 · 홈런 3 · 도루 5`)
})

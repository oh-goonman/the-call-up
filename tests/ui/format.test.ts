import { MIN_SALARY_K } from '../../src/career/rules'
import { releaseToPool, signFreeAgent } from '../../src/career/freeagents'
import { settleContracts } from '../../src/career/contracts'
import { agendaLabel, choiceView, ratingRows, STOP_KO, dayAction, fieldingOptions, formatBatLine, formatDate, formatPitchLine, ratingLabel, contractLine, faRows, formatEntry, formatSalary, payrollRows, rosterRows, serviceLabel, standingsRows, gamesBehind } from '../../src/ui/format'
import { emptyStat } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld } from '../career/fixtures'

const bat = (o: Partial<ReturnType<typeof emptyStat>['bat']>) => ({ ...emptyStat().bat, ...o })
const pit = (o: Partial<ReturnType<typeof emptyStat>['pitch']>) => ({ ...emptyStat().pitch, ...o })

test('타자 한 줄: 4타수 2안타 1홈런 2타점 1볼넷', () => {
  expect(formatBatLine(bat({ ab: 4, h: 2, hr: 1, rbi: 2, bb: 1 }))).toBe('4타수 2안타 1홈런 2타점 1볼넷')
  expect(formatBatLine(bat({ ab: 5, h: 1, k: 2, sb: 1, rbi: 1 }))).toBe('5타수 1안타 1타점 2삼진 1도루')
})
test('0인 항목은 생략하고 타수·안타는 항상 표시', () => {
  expect(formatBatLine(bat({}))).toBe('0타수 0안타')
  expect(formatBatLine(bat({ ab: 3, h: 0 }))).toBe('3타수 0안타')
})
test('투수 한 줄: 6이닝 3피안타 1실점(1자책) 7삼진, 6 1/3이닝 표기', () => {
  expect(formatPitchLine(pit({ outs: 5, h: 2, r: 3, ur: 1, k: 1, bb: 1, hbp: 1 }))).toBe('1 2/3이닝 2피안타 3실점(2자책) 1삼진 1볼넷 1사구')
  expect(formatPitchLine(pit({ outs: 18, h: 3, r: 1, k: 7 }))).toBe('6이닝 3피안타 1실점(1자책) 7삼진')
  expect(formatPitchLine(pit({ outs: 19, h: 3, r: 1, k: 7 }))).toBe('6 1/3이닝 3피안타 1실점(1자책) 7삼진')
  expect(formatPitchLine(pit({ outs: 20, h: 3, r: 1, k: 7, bb: 2, hr: 1 }))).toBe('6 2/3이닝 3피안타 1실점(1자책) 7삼진 2볼넷 1피홈런')
  expect(formatPitchLine(pit({ outs: 1, h: 0, r: 0, k: 1 }))).toBe('1/3이닝 0피안타 0실점(0자책) 1삼진')
})
test('formatDate: dayIndex 0 → 3월 27일, 5 → 4월 1일', () => {
  expect(formatDate(0)).toBe('3월 27일'); expect(formatDate(3)).toBe('3월 30일'); expect(formatDate(5)).toBe('4월 1일')
})
test('standingsRows는 승률 내림차순이고 팀 이름이 한국어', () => {
  const w = newWorld(1)
  const al = TEAMS.filter(t => t.league === 'AL')
  al.forEach((t, i) => { w.standings[`${t.id}:MLB`] = { w: 10 + i, l: 20 - i, rs: 0, ra: 0 } })
  const rows = standingsRows(w, 'MLB', 'AL')
  expect(rows).toHaveLength(15)
  expect(rows.map(r => r.w)).toEqual([...rows.map(r => r.w)].sort((a, b) => b - a))
  expect(rows[0].team).toBe(al.at(-1)!.nameKo); expect(rows[0].pct).toBe('.800')
  expect(standingsRows(w, 'A', 'NL')[0].team).toContain('산하 싱글A')
  expect(standingsRows(w, 'A', 'NL')[0].pct).toBe('.000')
  expect(ratingLabel('contact')).toBe('컨택')
})

import { formatNpcRows, settingsErrors } from '../../src/ui/format'
import { DEFAULT_SETTINGS } from '../../src/llm/settings'
import { toJson } from '../../src/save'

test('formatNpcRows: 6개 역할, 신뢰도는 0~100 정수이고 메디컬·기자·분석팀은 신뢰도가 보이지 않는다(null)', () => {
  const rows = formatNpcRows(newWorld(1))
  expect(rows.map(r => r.role)).toEqual(['감독', '코치', '메디컬', '프런트', '기자', '분석팀'])
  expect(rows.filter(r => ['메디컬', '기자', '분석팀'].includes(r.role)).map(r => r.trust)).toEqual([null, null, null])
  for (const r of rows.filter(r => ['감독', '코치', '프런트'].includes(r.role))) { expect(Number.isInteger(r.trust)).toBe(true); expect(r.trust).toBeGreaterThanOrEqual(0); expect(r.trust).toBeLessThanOrEqual(100); expect(r.name).toContain(" ") }
  for (const r of rows) expect(r.name).toContain(" ")
})
test('formatNpcRows: 팀이 바뀌면 다른 이름', () => {
  const w = newWorld(1), a = formatNpcRows(w).map(r => r.name)
  w.me.teamId = w.me.teamId === 'NYY' ? 'LAD' : 'NYY'
  expect(formatNpcRows(w).map(r => r.name)).not.toEqual(a)
})
test('settingsErrors: 정상은 빈 배열, javascript: 주소·범위 밖 간격·빈 모델은 문제를 돌려준다', () => {
  expect(settingsErrors(DEFAULT_SETTINGS)).toEqual([])
  expect(settingsErrors({ ...DEFAULT_SETTINGS, ollamaUrl: 'javascript:alert(1)' })).toHaveLength(1)
  expect(settingsErrors({ ...DEFAULT_SETTINGS, geminiMinIntervalMs: 999_999 })).toHaveLength(1)
  expect(settingsErrors({ ...DEFAULT_SETTINGS, geminiMinIntervalMs: Number.NaN })).toHaveLength(1)
  expect(settingsErrors({ ...DEFAULT_SETTINGS, ollamaModel: ' ', geminiModel: '' })).toHaveLength(2)
})
test('월드 JSON에는 설정·Gemini 키가 들어가지 않는다', () => {
  const w = newWorld(1)
  expect(toJson(w)).not.toContain('geminiKey')
})

test('rosterRows: 40행, 현역 26 → IL → 마이너, 현역은 overall 내림차순', () => {
  const w = newWorld(1)
  const rows = rosterRows(w, w.me.teamId)
  expect(rows).toHaveLength(40)
  expect(rows.filter(r => r.status === '현역')).toHaveLength(26)
  const order = rows.map(r => ['현역', 'IL', '40인(마이너)'].indexOf(r.status))
  expect(order).toEqual([...order].sort((a, b) => a - b))
})
test('rosterRows: IL 선수는 IL로 표시', () => {
  const w = newWorld(1)
  const id = w.forty[w.me.teamId].find(i => w.clubs[`${w.me.teamId}:MLB`].includes(i))!
  w.status[id].il = { sinceDay: 0, minDays: 10, long: false }
  const rows = rosterRows(w, w.me.teamId)
  expect(rows.filter(r => r.status === 'IL')).toHaveLength(1)
  expect(rows.filter(r => r.status === '현역')).toHaveLength(25)
})
test('serviceLabel', () => {
  const w = newWorld(1)
  const st = w.status[w.me.playerId]
  st.mlbDays = 0; st.optionsUsed = 0
  expect(serviceLabel(st)).toBe('서비스 0년 0일 · 옵션 3년 남음')
  st.mlbDays = 344; st.optionsUsed = 2
  expect(serviceLabel(st)).toBe('서비스 2년 0일 · 옵션 1년 남음')
})

test('STOP_KO: dfa·trade 항목', () => {
  expect(STOP_KO.dfa).toBe('40인에서 제외(DFA)')
  expect(STOP_KO.trade).toBe('이적')
})

test('formatSalary 경계값', () => {
  expect(formatSalary(0)).toBe('0만 달러'); expect(formatSalary(760)).toBe('76만 달러'); expect(formatSalary(999)).toBe('99.9만 달러')
  expect(formatSalary(1000)).toBe('100만 달러'); expect(formatSalary(29040)).toBe('2904만 달러')
})
test('contractLine 세 경우', () => {
  const w = newWorld(1)
  const f = w.forty[w.me.teamId][0]
  w.status[f].contract = { salaryK: 29040, yearsLeft: 3 }
  expect(contractLine(w, f)).toBe('MLB 계약 · 연봉 2904만 달러 · 3년 남음')
  w.status[f].contract = null
  expect(contractLine(w, f)).toBe('MLB 계약 · 최저 연봉 78만 달러')
  const minor = Object.keys(w.players).find(id => !TEAMS.some(t => w.forty[t.id].includes(id)))!
  const line = contractLine(w, minor)
  expect(line).toMatch(/^마이너 계약(?: 만료| · \d+년까지 \(남은 \d+시즌\))$/)
  w.status[minor].contract = { salaryK: 5000, yearsLeft: 2 } // 40인에서 빠진 선수에 남은 옛 계약
  expect(contractLine(w, minor)).toBe(line)
})
test('contractLine: 룰5 선수 표시', () => {
  const w = newWorld(1)
  const f = w.forty[w.me.teamId][0]
  w.status[f].contract = null
  w.status[f].rule5 = { from: 'LAD' }
  expect(contractLine(w, f)).toBe('MLB 계약 · 최저 연봉 78만 달러 · 룰5 지명(시즌 내내 MLB)')
  w.status[f].contract = { salaryK: 1000, yearsLeft: 1 }
  expect(contractLine(w, f)).toBe('MLB 계약 · 연봉 100만 달러 · 1년 남음 · 룰5 지명(시즌 내내 MLB)')
})
test('contractLine: 40인 밖이어도 내 다년 계약은 그대로 보여준다', () => {
  const w = newWorld(1), id = w.me.playerId
  expect(TEAMS.some(t => w.forty[t.id].includes(id))).toBe(false)
  w.status[id].contract = { salaryK: 5000, yearsLeft: 2 }
  expect(contractLine(w, id)).toBe('MLB 계약 · 연봉 500만 달러 · 2년 남음')
  w.status[id].contract = null
  expect(contractLine(w, id)).toBe('마이너 계약 · 2032년까지 (남은 6시즌)')
})
test('payrollRows: 30개, 내림차순, 합이 payroll과 같다', () => {
  const w = newWorld(1)
  const rows = payrollRows(w)
  expect(rows).toHaveLength(30)
  expect(rows.map(r => r.payroll)).toEqual(rows.map(r => r.payroll).sort((a, b) => b - a))
  for (const r of rows) {
    expect(r.payroll).toBe(w.forty[r.teamId].reduce((s, id) => s + (w.status[id].contract?.salaryK ?? MIN_SALARY_K), 0))
    expect(r.room).toBe(r.budget - r.payroll - r.tax)
  }
})
test('faRows: marketValue 내림차순 limit명, 빈 풀은 []', () => {
  const w = newWorld(1)
  expect(faRows(w, 5)).toEqual([])
  const ids = w.forty[w.me.teamId].slice(0, 6)
  w.freeAgents = ids
  const rows = faRows(w, 4)
  expect(rows).toHaveLength(4)
  expect(rows.map(r => r.ask)).toEqual(rows.map(r => r.ask).sort((a, b) => b - a))
})

import { clauseDraft, draftTerms, talkRows, termsLine } from '../../src/ui/format'
import { clauseError } from '../../src/career/clauses'

test('termsLine', () => {
  expect(termsLine({ years: 3, salaryK: 5000 })).toBe('3년 · 연 500만 달러')
})
test('talkRows: 팀·종류·조건·마감·상태 문구', () => {
  const w = newWorld(1)
  expect(talkRows(w)).toEqual([])
  const base = { round: 0, history: [], terms: { years: 1, salaryK: 760 } }
  w.me.talks = [
    { ...base, kind: 'arbitration', teamId: 'NYY', state: 'open', deadlineWeek: 3 },
    { ...base, kind: 'extension', teamId: 'LAD', state: 'agreed', deadlineWeek: null },
    { ...base, kind: 'fa', teamId: 'BOS', state: 'final', deadlineWeek: 4 },
    { ...base, kind: 'fa', teamId: 'SEA', state: 'failed', deadlineWeek: 4 },
  ]
  const team = (id: string) => TEAMS.find(t => t.id === id)!.nameKo
  const terms = '1년 · 연 76만 달러'
  expect(talkRows(w)).toEqual([
    { teamId: 'NYY', team: team('NYY'), kind: '연봉 조정', terms, deadline: '비시즌 4주차까지', state: '협상 중' },
    { teamId: 'LAD', team: team('LAD'), kind: '연장 계약', terms, deadline: '비시즌 2주차까지', state: '계약 완료' },
    { teamId: 'BOS', team: team('BOS'), kind: 'FA 계약', terms, deadline: '비시즌 5주차까지', state: '합의 (수락해야 계약)' },
    { teamId: 'SEA', team: team('SEA'), kind: 'FA 계약', terms, deadline: '비시즌 5주차까지', state: '결렬' },
  ])
})

test('talkRows: 시즌 중 FA는 남은 답변 기한을 적는다', () => {
  const w = newWorld(1)
  const talk = { kind: 'fa' as const, teamId: 'BOS', round: 0, state: 'open' as const, history: [], terms: { years: 1, salaryK: 760 }, deadlineWeek: null }
  w.me.talks = [{ ...talk, deadlineDay: w.year * 1000 + w.dayIndex + 2 }]
  expect(talkRows(w)[0].deadline).toBe('답변 기한 2일 남음')
  w.dayIndex += 2
  expect(talkRows(w)[0].deadline).toBe('오늘 답해야 합니다')
})

test('termsLine: 조항과 마이너 계약', () => {
  expect(termsLine({ years: 4, salaryK: 10_000, bonusK: 4000, deferPct: 0.3, option: { by: 'club', salaryK: 10_000 }, optOutAfter: 2, noTrade: true, noDemotion: true, incentive: { kind: 'pa', target: 500, bonusK: 1000 } }))
    .toBe('4년 · 연 1000만 달러 · 계약금 400만 달러 · 유예 30% · 구단 옵션 · 옵트아웃(2년 뒤) · 트레이드 거부권 · 강등 거부 · 인센티브 타석 500 → 100만 달러')
  expect(termsLine({ years: 1, salaryK: 1000, incentive: { kind: 'allstar', target: 1, bonusK: 500 } })).toBe('1년 · 연 100만 달러 · 인센티브 올스타 → 50만 달러')
  expect(termsLine({ years: 1, salaryK: 100, minor: true })).toBe('1년 · 연 10만 달러 · 마이너 계약')
})
test('contractLine: 조항과 마이너 계약', () => {
  const w = newWorld(1)
  const f = w.forty[w.me.teamId][0]
  w.status[f].contract = { salaryK: 10_000, yearsLeft: 4, optOutAt: 2, noTrade: true, option: { by: 'player', salaryK: 10_000 } }
  expect(contractLine(w, f)).toBe('MLB 계약 · 연봉 1000만 달러 · 4년 남음 · 선수 옵션 · 옵트아웃(2년 뒤) · 트레이드 거부권')
  w.status[f].contract = { salaryK: 1000, yearsLeft: 1, minor: true }
  expect(contractLine(w, f)).toBe('MLB 계약 · 연봉 100만 달러 · 1년 남음')
})
test('clauseDraft: 역제안의 한도 초과 조항은 clauseError가 없는 값으로 채운다', () => {
  const bad = { years: 2, salaryK: 1004, bonusK: 9000, incentive: { kind: 'pa' as const, target: 500, bonusK: 5000 }, deferPct: 0.3, noTrade: true }
  const t = draftTerms(clauseDraft(bad), 1000, 2)
  expect(clauseError(t)).toBeNull()
  expect(t).toEqual({ years: 2, salaryK: 1000, bonusK: 2000, deferPct: 0.3, noTrade: true, incentive: { kind: 'pa', target: 500, bonusK: 1000 } })
})
test('draftTerms: 빈 입력은 조항 없음, 옵션 연봉은 요청 연봉, 목표 없는 인센티브는 거절', () => {
  const none = clauseDraft({ years: 3, salaryK: 5000 })
  expect(draftTerms(none, 5000, 3)).toEqual({ years: 3, salaryK: 5000 })
  expect(draftTerms({ ...none, option: 'player', optOut: '1' }, 6000, 3)).toEqual({ years: 3, salaryK: 6000, option: { by: 'player', salaryK: 6000 }, optOutAfter: 1 })
  expect(clauseError(draftTerms({ ...none, incKind: 'pa', incBonus: '1' }, 5000, 3))).not.toBeNull()
  expect(clauseError(draftTerms({ ...none, incKind: 'award', incBonus: '1' }, 5000, 3))).toBeNull()
})
test('talkRows: 마이너 제안', () => {
  const w = newWorld(1)
  w.me.talks = [{ kind: 'fa', teamId: 'BOS', round: 0, state: 'final', terms: { years: 1, salaryK: 100, minor: true }, history: [], deadlineWeek: null }]
  expect(talkRows(w)[0].terms).toContain('마이너 계약')
})
test('formatEntry: 드래프트·국제 계약·마이너 계약, 금액은 만 달러', () => {
  expect(formatEntry({ kind: 'draft', round: 3, pick: 74, bonusK: 1100 })).toBe('드래프트 3라운드(전체 74순위) · 계약금 110만 달러 · 6시즌')
  expect(formatEntry({ kind: 'intl', round: 0, pick: 0, bonusK: 450 })).toBe('국제 계약 · 계약금 45만 달러 · 6시즌')
  expect(formatEntry({ kind: 'free', round: 0, pick: 0, bonusK: 0 })).toBe('마이너 계약 입단 · 6시즌')
})
test('dayAction: 수비 훈련에만 포지션이 붙는다', () => {
  expect(dayAction('fielding', '2B')).toEqual({ kind: 'fielding', position: '2B' })
  expect(dayAction('fielding')).toEqual({ kind: 'fielding' })
  expect(dayAction('batting', '2B')).toEqual({ kind: 'batting' })
})
test('fieldingOptions: 주 포지션과 확정된 포지션만, 투수는 없음', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  expect(fieldingOptions(me, [])).toEqual([['SS', '유격수 (숙련 80)']])
  expect(fieldingOptions(me, ['2B'])).toContainEqual(['2B', '2루수 (숙련 0)'])
  expect(fieldingOptions({ ...me, posSkill: null }, [])).toEqual([])
})

test('ratingRows: 입단·지난 시즌 대비 차이, 기준이 없으면 -', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  expect(ratingRows(w)[0].slice(2, 4)).toEqual(['-', '0'])
  me.bat.contact += 3
  w.me.seasons = [{ year: 2027, teamId: w.me.teamId, level: 'A', stat: emptyStat(), ratings: { contact: me.bat.contact + 2 } }]
  expect(ratingRows(w)[0]).toEqual(['컨택', me.bat.contact, '-2', '+3', '-'])
  delete w.me.startRatings
  expect(ratingRows(w)[0][3]).toBe('-')
})

test('formatBatLine: 대타 횟수 표시', () => {
  expect(formatBatLine(bat({ ph: 1 }))).toContain('대타 1')
  expect(formatBatLine(bat({ ph: 0 }))).not.toContain('대타')
})

test('agendaLabel: 말하는 사람: 표제어, 없으면 표제어만', () => {
  const item = { id: 'a', kind: 'notice' as const, text: '', done: false }
  expect(agendaLabel({ ...item, from: 'manager', title: '기용' })).toBe('감독: 기용')
  expect(agendaLabel({ ...item, title: '팀 미팅' })).toBe('팀 미팅')
  expect(agendaLabel({ ...item, kind: 'chat', from: 'manager', title: '성적' })).toBe('감독: 성적')
  expect(agendaLabel({ ...item, kind: 'chat', from: 'media', title: '인터뷰' })).toBe('기자: 인터뷰')
})
test('choiceView: 계약 화면과 같은 버튼 이름과 결과 설명', () => {
  const w = newWorld(1)
  expect(choiceView(w)).toBeNull()
  w.me.choice = { kind: 'outright' }
  expect(choiceView(w)).toMatchObject({ title: '아웃라이트 거부', yes: '행사' })
  expect(choiceView(w)!.text).toContain('남은 계약이 사라집니다')
  w.me.choice = { kind: 'qo' }
  expect(choiceView(w)).toMatchObject({ yes: '수락' })
  expect(choiceView(w)!.title).toContain('퀄리파잉 오퍼: 연봉')
})

import { STRATEGY_KO } from '../../src/ui/format'

test('계약 방침 이름', () => {
  expect(Object.values(STRATEGY_KO)).toEqual(['상황에 맞게', '연장 계약 노리기', 'FA까지 가기'])
})

test('faRows: 원 소속팀을 적고, 계약한 선수도 계약한 팀과 함께 남긴다', () => {
  const w = newWorld(1)
  const id = w.clubs['NYY:MLB'].find(x => w.players[x].position !== 'P')!
  releaseToPool(w, 'NYY', id)
  const row = () => faRows(w, 999).find(r => r.id === id)!
  expect([row().from, row().to, row().terms]).toEqual(['NYY', null, null])
  signFreeAgent(w, 'LAD', id, { salaryK: 5000, yearsLeft: 2 }, 'MLB')
  expect([row().from, row().to, row().terms]).toEqual(['NYY', 'LAD', '2년 · 연 500만 달러'])
  w.status[id].contract = null // 남은 FA를 마이너 계약으로 데려간 경우
  expect(row().terms).toBe('마이너 계약')
  settleContracts(w) // 새 시장이 열리면 지난 계약은 내린다
  expect(faRows(w, 999).filter(r => r.to === 'LAD' && r.id === id)).toEqual([])
})

test('faRows: 한도 없이 풀 전체를 보이고, 영입에 밀려 방출된 선수는 방출 표시가 붙으며 새 시장에서 지운다', () => {
  const w = newWorld(1)
  w.freeAgents = w.forty[w.me.teamId].slice(0, 30).filter(id => id !== w.me.playerId)
  expect(faRows(w)).toHaveLength(w.freeAgents.length) // 15명에서 자르지 않는다
  const id = w.clubs['NYY:MLB'].find(x => w.players[x].position !== 'P')!
  releaseToPool(w, 'NYY', id) // 계약 만료처럼 그냥 풀로
  expect(faRows(w).find(r => r.id === id)!.cut).toBe(false)
  const { released } = signFreeAgent(w, 'LAD', id, { salaryK: 5000, yearsLeft: 2 }, 'MLB')
  expect(faRows(w).find(r => r.id === released)!.cut).toBe(true) // LAD가 영입하며 밀어낸 선수
  settleContracts(w)
  expect(w.status[released]?.faCut).toBeUndefined()
})

test('입력칸의 금액은 만 달러', () => {
  const t = { years: 3, salaryK: 5000, bonusK: 1500, incentive: { kind: 'pa' as const, target: 500, bonusK: 200 } }
  const d = clauseDraft(t)
  expect([d.bonus, d.incBonus]).toEqual(['150', '20'])
  expect(draftTerms(d, 5000, 3)).toEqual(t)
})
test('rosterRows: 내 선수 이름에 등번호를 붙이지 않는다', () => {
  const w = newWorld(1); w.me.number = 2; w.forty[w.me.teamId][0] = w.me.playerId
  const name = w.players[w.me.playerId].name
  const names = rosterRows(w, w.me.teamId).map(r => r.name)
  expect(names).toContain(name)
})

test('승차는 선두와의 승패 차의 절반이고 선두는 -', () => {
  expect(gamesBehind({ w: 23, l: 13 }, { w: 23, l: 13 })).toBe('-')
  expect(gamesBehind({ w: 23, l: 13 }, { w: 21, l: 15 })).toBe('2.0')
  expect(gamesBehind({ w: 23, l: 13 }, { w: 22, l: 15 })).toBe('1.5')
})

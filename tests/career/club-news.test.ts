import { farewellPlayer, isCore, rememberTeam, resignPlayer, thanksCoach, thanksPlayer, trackMoves, welcomeCoach, welcomeManager, welcomePlayer } from '../../src/career/club-news'
import { swapPlayers } from '../../src/career/roster'
import { signFreeAgent, releaseToPool } from '../../src/career/freeagents'
import { teamDisplayName, TEAMS } from '../../src/data/teams'
import { clubKey, type World } from '../../src/career/world'
import { newWorld } from './fixtures'

const posts = (w: World) => w.news.filter(n => n.kind === 'club')
const last = (w: World) => posts(w).at(-1)!
const mlb = (w: World, t: string) => w.clubs[clubKey(t, 'MLB')]
/** 내 구단이 아닌 팀의 선수 하나(같은 레벨·포지션 교환 상대용) */
const other = (w: World) => TEAMS.find(t => t.id !== w.me.teamId)!.id

test('기사 형식: 영단어는 첫 글자만 대문자, 선수 환영·복귀·감사·은퇴·재계약', () => {
  const w = newWorld(1), t = w.me.teamId, name = (id: string) => w.players[id].name
  const id = mlb(w, other(w)).find(x => w.players[x].position !== 'P')!
  w.forty[t].push(id)   // 내 40인에 들어온 것으로 본다
  welcomePlayer(w, id, '트레이드')
  expect(last(w).title).toBe(`Welcome 🤝 ${name(id)}`)
  expect(last(w).text).toBe(`${name(id)} 선수가 트레이드로 ${teamDisplayName(t, 'MLB')}에 합류합니다!\n${name(id)} 선수에게 뜨거운 환영 바랍니다!`)
  rememberTeam(w, id, t)   // 내 구단에서 뛴 적이 있다
  welcomePlayer(w, id, 'FA')
  expect(last(w).title).toBe(`Welcome Back ↪️ ${name(id)}`)
  expect(last(w).text).toContain('다시 한번'); expect(last(w).text).toContain('다시 돌아온')
  thanksPlayer(w, id, 'FA', other(w))
  expect(last(w).title).toBe(`Thank You, ${name(id)}`)
  expect(last(w).text).toContain(`FA를 통해 ${teamDisplayName(other(w), 'MLB')}`)
  resignPlayer(w, id)
  expect(last(w).title).toBe(`Re-sign ✨ ${name(id)}`); expect(last(w).text).toContain('동행을 이어갑니다!')
  farewellPlayer(w, id)
  expect(last(w).title).toBe(`Farewell 💐 ${name(id)}`); expect(last(w).text).toContain('선수 생활을 마무리')
})
test('내 선수 본인과 40인이 아닌 선수는 기사로 쓰지 않는다', () => {
  const w = newWorld(1), n = posts(w).length
  welcomePlayer(w, w.me.playerId, 'FA'); thanksPlayer(w, w.me.playerId, 'FA', other(w)); resignPlayer(w, w.me.playerId); farewellPlayer(w, w.me.playerId)
  const minor = w.clubs[clubKey(other(w), 'A')][0]
  welcomePlayer(w, minor, 'FA')   // 40인이 아니다
  expect(posts(w).length).toBe(n)
})
test('감독·코치 기사', () => {
  const w = newWorld(1), t = teamDisplayName(w.me.teamId, 'MLB')
  welcomeManager(w, 'Kim Lee'); expect(last(w).title).toBe('Welcome 🤝 Kim Lee'); expect(last(w).text).toContain(`Kim Lee 감독이 ${t}의 새로운 사령탑으로 부임합니다!`)
  welcomeCoach(w, 'Park Joon'); expect(last(w).text).toContain('새로운 코치로 합류합니다!')
  thanksCoach(w, 'Park Joon'); expect(last(w).title).toBe('Thank You, Park Joon'); expect(last(w).text).toContain('동행을 마무리합니다.')
})
test('트레이드: 내 40인이 나가면 감사, 들어오면 환영(복귀면 Welcome Back), 방출은 기사가 없다', () => {
  const w = newWorld(1), t = w.me.teamId, o = other(w)
  const a = mlb(w, t).find(x => x !== w.me.playerId && w.players[x].position === 'SS' ? true : false) ?? mlb(w, t).find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  const pos = w.players[a].position
  const b = mlb(w, o).find(x => w.players[x].position === pos)!
  expect(w.forty[t].includes(a)).toBe(true)
  trackMoves(w, [a, b], '트레이드', () => swapPlayers(w, a, b))
  const titles = posts(w).map(n => n.title)
  expect(titles).toContain(`Thank You, ${w.players[a].name}`); expect(titles).toContain(`Welcome 🤝 ${w.players[b].name}`)
  const n = posts(w).length
  releaseToPool(w, t, b)   // 방출
  expect(posts(w).length).toBe(n)
  // b가 내 구단에서 나갔다가(과거 소속에 기록) 다시 오면 복귀
  w.status[b].past = [t]
  w.forty[t].push(b)
  welcomePlayer(w, b, 'FA')
  expect(last(w).title).toBe(`Welcome Back ↪️ ${w.players[b].name}`)
})
test('FA: 내 구단에서 계약이 끝나 FA로 나간 선수가 다른 구단과 계약하면 감사 기사', () => {
  const w = newWorld(1), t = w.me.teamId, o = other(w)
  const f = mlb(w, t).find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  releaseToPool(w, t, f); w.status[f].faExit = true
  const n = posts(w).length
  signFreeAgent(w, o, f, { salaryK: 5000, yearsLeft: 2 }, 'MLB')
  expect(posts(w).length).toBe(n + 1); expect(last(w).title).toBe(`Thank You, ${w.players[f].name}`)
  expect(w.status[f].faExit).toBeUndefined()
  expect(w.status[f].past).toContain(t)
})
test('핵심 선수 판정: 팀 능력 상위 3명', () => {
  const w = newWorld(1), t = w.me.teamId
  const top = [...mlb(w, t)].sort((a, b) => (isCore(w, t, b) ? 1 : 0) - (isCore(w, t, a) ? 1 : 0)).slice(0, 3)
  expect(top.every(id => isCore(w, t, id))).toBe(true)
  expect(mlb(w, t).filter(id => isCore(w, t, id))).toHaveLength(3)
})

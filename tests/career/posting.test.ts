import { runAmateurDraft, entryFor } from '../../src/career/draft'
import { ruleDecisions } from '../../src/career/decisions'
import { stepDay } from '../../src/career/career'
import { createMyPlayer } from '../../src/career/generate'
import { entryOffers, type Offer } from '../../src/career/offers'
import { overall } from '../../src/career/overall'
import { clubKey, createWorld, myRng } from '../../src/career/world'
import { INTL_NATIONALITY_WEIGHTS, NATIONALITY_WEIGHTS } from '../../src/data/teams'
import { hitterInput, newWorld } from './fixtures'

const pro = { ...hitterInput, age: 27, route: 'posting' as const }

test('포스팅은 대한민국·일본·대만·멕시코의 25세 이상만', () => {
  expect(() => createMyPlayer(myRng(1), { ...pro, age: 24 }, 'AAA')).toThrow('25세')
  expect(() => createMyPlayer(myRng(1), { ...pro, nationality: 'USA' }, 'AAA')).toThrow('포스팅')
  for (const nationality of ['KOR', 'JPN', 'TPE', 'MEX'] as const) {
    const p = createMyPlayer(myRng(1), { ...pro, nationality }, 'AAA')
    expect(entryFor(p, 'AAA', 'posting').kind).toBe('posting')
  }
})

test('거쳐 온 리그 수준만큼 잘한다: 일본 > 대한민국 > 대만', () => {
  const mean = (nationality: 'JPN' | 'KOR' | 'TPE') =>
    Array.from({ length: 40 }, (_, s) => overall(createMyPlayer(myRng(s), { ...pro, nationality }, 'AAA'))).reduce((a, b) => a + b, 0) / 40
  expect(mean('JPN') - mean('KOR')).toBeCloseTo(3, 0)
  expect(mean('KOR') - mean('TPE')).toBeCloseTo(3, 0)
})

test('캐나다와 푸에르토리코는 드래프트 대상이다', () => {
  for (const nationality of ['CAN', 'PUR'] as const) {
    const p = createMyPlayer(myRng(1), { ...hitterInput, nationality, age: 19 }, 'A')
    expect(entryFor(p, 'A').kind).toBe('draft')
  }
})

test('국적 비율은 합이 100이고, 국제 계약 비율은 드래프트 대상(미국·캐나다·푸에르토리코)이 없이 중남미 중심이다', () => {
  expect(Object.values(NATIONALITY_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(100)
  expect(Object.values(INTL_NATIONALITY_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(100)
  for (const n of ['USA', 'CAN', 'PUR'] as const) expect(INTL_NATIONALITY_WEIGHTS[n] ?? 0).toBe(0)
  expect(INTL_NATIONALITY_WEIGHTS.DOM! + INTL_NATIONALITY_WEIGHTS.VEN!).toBeGreaterThan(70)
})

test('아마추어 지명에 캐나다·푸에르토리코 선수가 섞인다', () => {
  const w = newWorld(1)
  const nations = new Set(runAmateurDraft(w).map(d => w.players[d.id].nationality))
  expect([...nations].sort()).toEqual(['CAN', 'PUR', 'USA'])
})

/** 메이저 제안과 트리플A 제안이 하나씩 나오는 시드를 찾아 각각 입단한다 */
function signed(level: 'MLB' | 'AAA') {
  for (let seed = 1; seed < 40; seed++) {
    const me = { ...pro, nationality: 'JPN' as const }
    const offer: Offer | undefined = entryOffers({ seed, me }).find(o => o.level === level)
    if (offer) return { offer, seed, me, w: createWorld({ seed, me, teamId: offer.teamId }) }
  }
  throw new Error(`${level} 제안이 없습니다`)
}

test('제안: 내 종합이 그 팀 같은 포지션 주전 이상이면 메이저, 아니면 트리플A', () => {
  const me = { ...pro, nationality: 'JPN' as const }
  const mine = Math.round(overall(createMyPlayer(myRng(3), me, 'AAA')))
  const list = entryOffers({ seed: 3, me })
  expect(list).toHaveLength(3)
  for (const o of list) {
    expect(o.level).toBe(mine >= (o.rival ?? 0) ? 'MLB' : 'AAA')
    if (o.level === 'MLB') expect(o).toMatchObject({ bonusK: 0, years: 3 })
    else { expect(o.bonusK).toBeGreaterThan(0); expect(o.salaryK).toBeUndefined() }
  }
})

test('메이저 계약: 26인·40인에 들어가고 제안한 연봉·기간으로 시작한다', () => {
  const { w, offer } = signed('MLB')
  const id = w.me.playerId
  expect(w.me.level).toBe('MLB')
  expect(w.clubs[clubKey(offer.teamId, 'MLB')]).toContain(id)
  expect(w.forty[offer.teamId]).toContain(id)
  expect(w.status[id].contract).toEqual({ salaryK: offer.salaryK, yearsLeft: offer.years })
  expect(w.news.at(-1)!.bio).toContain('포스팅')
})

test('마이너 계약: 트리플A에서 40인 밖으로 시작한다', () => {
  const { w, offer } = signed('AAA')
  const id = w.me.playerId
  expect(w.me.level).toBe('AAA')
  expect(w.clubs[clubKey(offer.teamId, 'AAA')]).toContain(id)
  expect(w.forty[offer.teamId]).not.toContain(id)
  expect(w.status[id].contract).toBeNull()
  expect(w.me.earningsK).toBeGreaterThan(0)
})

test('포스팅으로 시작한 선수도 시즌이 흘러간다', async () => {
  for (const level of ['MLB', 'AAA'] as const) {
    const { w } = signed(level)
    for (let d = 0; d < 20; d++) await stepDay(w, { kind: 'rest' }, ruleDecisions)
    expect(w.dayIndex).toBe(20)
  }
}, 120_000)

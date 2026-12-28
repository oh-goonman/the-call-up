import { stepDay } from '../src/career/career'
import { ruleDecisions } from '../src/career/decisions'
import { createWorld } from '../src/career/world'
import { hashSeed } from '../src/sim/rng'
import { hitterInput, nextWeek } from '../tests/support/career'
import { num, type Opts } from './stats'

// 커리어 하루 처리 속도: 주 스레드에서 월드 하나를 정규시즌 days일(구단 운영·부상·소식 포함) 진행하고, 원하면 비시즌 weeks주를 더 진행한다.
// 하루·한 주당 시간과 끝난 월드의 해시를 낸다. 최적화 전후로 해시가 같아야 결과를 바꾸지 않은 것이다.
// 프로파일: node --cpu-prof scripts/lab.mjs days --workers 1 --keep

export async function runDays(o: Opts): Promise<void> {
  const days = num(o, 'days', 60), weeks = num(o, 'weeks', 0), seed = num(o, 'seed', 1)
  const w = createWorld({ seed, me: hitterInput })
  let t = performance.now(), d = 0
  for (; d < days && w.phase !== 'offseason'; d++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  const perDay = (performance.now() - t) / Math.max(1, d)
  if (weeks > 0) for (; d < 700 && w.phase !== 'offseason'; d++) await stepDay(w, { kind: 'rest' }, ruleDecisions, { fast: true })
  t = performance.now()
  let k = 0
  for (; k < weeks && w.phase === 'offseason'; k++) await nextWeek(w, ruleDecisions)
  const perWeek = (performance.now() - t) / Math.max(1, k)
  console.log(`정규시즌 ${Math.min(d, days)}일 · 하루 ${perDay.toFixed(0)}ms${k ? ` · 비시즌 ${k}주 · 한 주 ${perWeek.toFixed(0)}ms` : ''} · 해시 ${hashSeed(JSON.stringify(w)).toString(16)}`)
}

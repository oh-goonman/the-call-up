// 밸런스 실험실 진입점. scripts/lab.mjs가 이 파일을 묶어 주 스레드와 워커에서 함께 쓴다.
import { armTask, runArmSlot, type ArmTask } from './armslot'
import { runBench } from './bench'
import { runDays } from './days'
import { runLevels } from './levels'
import { fuzzTask, runFuzz, type FuzzTask } from './fuzz'
import { careersTask, runCareers, type CareersTask } from './careers'
import { batRatingsTask, runBatRatings, type BatRatingsTask } from './bat-ratings'
import { leagueTask, runLeagueAvg, type LeagueTask } from './league'
import { nationsTask, runNations, type NationsTask } from './nations'
import { ovrTask, runOvr, type OvrTask } from './ovr'
import { runPitches } from './pitches'
import { runSwing } from './swing'
import { runAbs } from './abs'
import { intlRostersTask, runIntlRosters, type IntlRostersTask } from './intl-rosters'
import { profileTask, runProfile, type ProfileTask } from './profile'
import { ratingsTask, runRatings, type RatingsTask } from './ratings'
import { runSeason, runSeasonRatings, seasonTask, type SeasonTask } from './season'
import { sec, type Opts, type Pool } from './stats'
import { runStyles, stylesTask, type StylesTask } from './styles'

type Task = StylesTask | LeagueTask | SeasonTask | ProfileTask | ArmTask | RatingsTask | BatRatingsTask | NationsTask | IntlRostersTask | FuzzTask | CareersTask | OvrTask

export function runTask(t: Task): unknown {
  switch (t.kind) {
    case 'styles': return stylesTask(t)
    case 'league': return leagueTask(t)
    case 'season': return seasonTask(t)
    case 'profile': return profileTask(t)
    case 'armslot': return armTask(t)
    case 'ratings': return ratingsTask(t)
    case 'batRatings': return batRatingsTask(t)
    case 'nations': return nationsTask(t)
    case 'intlRosters': return intlRostersTask(t)
    case 'fuzz': return fuzzTask(t)
    case 'careers': return careersTask(t)
    case 'ovr': return ovrTask(t)
  }
}

/** 워커로 나눠 돈 결과가 한 스레드에서 차례로 돈 결과와 똑같은지 본다 */
async function runCheck(o: Opts, pool: Pool): Promise<void> {
  const games = Number(o.games ?? 20)
  const tasks: Task[] = [
    ...[0, 1, 2, 3].flatMap(l => [0, games / 2].map(from => ({ kind: 'styles' as const, league: l, from, to: from + games / 2, variants: ['bat:power', 'run:runner', 'pit:doctorK'] }))),
    ...[1, 2].map(seed => ({ kind: 'league' as const, seed, games })),
  ]
  let t = performance.now()
  const par = await pool.run(tasks)
  const tp = performance.now() - t
  t = performance.now()
  const ser = tasks.map(runTask)
  const ts = performance.now() - t
  const same = JSON.stringify(par) === JSON.stringify(ser)
  console.log(`작업 ${tasks.length}개 · 워커 ${sec(tp)} · 한 스레드 ${sec(ts)} · ${same ? '결과 같음' : '결과 다름!'}`)
  if (!same) throw new Error('병렬 결과가 직렬과 다르다: 엔진에 모듈 상태나 입력 변경이 있는지 본다')
}

const EXPERIMENTS: Record<string, { desc: string; run(o: Opts, pool: Pool): Promise<void> }> = {
  styles: { desc: '스타일 균형(짝 비교·조기 종료). --only bat:power,pit --games 200 --round 16 --max 160 --z 3 --limit 0.35', run: runStyles },
  league: { desc: '리그 평균(리그 여러 개로 나눠 합산). --games 6000 --shards 24', run: runLeagueAvg },
  levels: { desc: '레벨별 리그 집계. --engine physics --games 1500 --env off --levels MLB,AAA', run: runLevels },
  season: { desc: '정규시즌 통째로(월드 여러 개, 경기만 치르고 구단 운영은 없음). --seeds 6 --seed 1', run: runSeason },
  profile: { desc: '스타일별 타석 성적 모양(K·BB·HR·2B·땅볼·뜬공). --only bat --pa 60000 --vs-bat allround --vs-pit funky', run: runProfile },
  armslot: { desc: '투구폼별 실점·땅볼·좌우 상성 폭. --leagues 24 --games 400 --hand-games 200', run: runArmSlot },
  ratings: { desc: '투수 능력치별 실점 효과(한 팀 투수 전원 +delta, 짝 비교). --only stuff,movement --delta 10 --leagues 48 --games 200', run: runRatings },
  'bat-ratings': { desc: '타자 능력치별 득점·실점·득실차(한 팀 야수 전원 +delta, 짝 비교). --only contact,speed --delta 10', run: runBatRatings },
  'season-ratings': { desc: '시즌 단위 투수 능력치 효과(절반 구단 투수 +delta, 기본 시즌과 짝). --only stamina,velocity,control --seeds 12', run: runSeasonRatings },
  ovr: { desc: '같은 overall에서 타자·투수 활약 비교(개막 overall 구간별 득점 가치·평가 점수, 메이저 overall 분포). --seeds 6 --step 5', run: runOvr },
  nations: { desc: '국적 분포(시즌·비시즌을 여러 해 진행하며 메이저 26인 국적 비율). --years 6 --seeds 6', run: runNations },
  'intl-rosters': { desc: '국가대표 명단 출신(메이저·마이너·자국 리그·다른 나라 리그)을 실제 명단과 견준다. --seeds 6', run: runIntlRosters },
  swing: { desc: '새 타격 물리(위치별 스윙·헛스윙, 타구, 능력치 짝 비교, 속도). --pa 100000', run: runSwing },
  abs: { desc: 'ABS 챌린지(경기당 횟수, 역할·눈썰미별 성공률, 다 쓰는 비율). --games 3000', run: runAbs },
  pitches: { desc: '새 투구·판정 물리(구종별 궤적, 심판, 프레이밍, 키). --pitches 200000 --seed 1', run: runPitches },
  bench: { desc: '엔진 속도(주 스레드, 경기당 ms와 결과 검사합). --games 500 --leagues 4 --reps 3. 프로파일은 node --cpu-prof scripts/lab.mjs bench', run: runBench },
  careers: { desc: '선수 경력 진단: 개막 메이저 선수의 다음 해 소속(나이·서비스별), 한 해 서비스, 데뷔 정착, 6년 이상의 출신. --years 8 --seeds 6', run: runCareers },
  fuzz: { desc: '버그 사냥: 내 선수가 무작위로 고르며 여러 해 진행(멈춤·명단 문제·선수 수). --years 10 --seeds 6', run: runFuzz },
  days: { desc: '커리어 하루 처리 속도와 월드 해시(주 스레드). --days 60 --weeks 0 --seed 1. 프로파일은 node --cpu-prof scripts/lab.mjs days --workers 1 --keep', run: runDays },
  check: { desc: '병렬과 직렬 결과가 같은지 확인. --games 20', run: runCheck },
}

export async function main(name: string | undefined, o: Opts, pool: Pool): Promise<void> {
  const e = name ? EXPERIMENTS[name] : undefined
  if (!e) {
    console.log('npm run lab -- <실험> [--workers N] [옵션]\n')
    for (const [k, v] of Object.entries(EXPERIMENTS)) console.log(`  ${k.padEnd(8)} ${v.desc}`)
    if (name) throw new Error(`없는 실험: ${name}`)
    return
  }
  await e.run(o, pool)
}

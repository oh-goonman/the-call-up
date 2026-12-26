# 콜업 명세서

현재 코드가 하는 일을 주제별로 정리한 문서다. 플레이어를 위한 설명은 [플레이 가이드](../guide/01-시작과-내-선수.md)와 [NPC 문서](../guide/npc/00-개요.md)에 있다. 숫자의 원본은 [rules.ts](../../src/career/rules.ts)이며, 문서와 코드가 다르면 코드가 맞다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [경기 시뮬레이션](game-simulation.md) | 투구 단위 계산, 스타일 배수가 들어가는 곳, 타구 물리·수비·주루, 투수 교체, 날씨·바람, 리그 평균 |
| [시즌과 일정](season.md) | 리그 구성, 일정, 포스트시즌, 시상 |
| [선수와 성장](player.md) | 생성(시작 레벨·체격·경쟁 강도), 능력치, 스타일 목록과 바꾸기, 구종·투구폼, 훈련, 피로·누적 피로, 부상, 포지션 |
| [로스터와 거래](roster.md) | 26인·40인, 옵션, IL, 웨이버, 트레이드, 룰5 |
| [레벨별 선수 평가](performance.md) | 레벨별 시즌 기록, 다년 수준·꾸준함, 평가별 기록 기간 |
| [계약과 돈](contracts.md) | 연봉, 연장 계약, 협상, FA, QO, 구단 예산, 에이전트 단계 |
| [하루 진행과 사람들](day-and-people.md) | 일정 목록, 면담, 요청, 평가, 소식 |
| [비시즌과 대회](offseason.md) | 20주 일정, 스프링캠프, 국제대회, AFL |
| [프런트와 감독](staff.md) | 프런트 7성향, 감독 3분야 성향, 순위권 보정, 감독 평가·경질·선임, 타순·투수 기용·벤치 활용, 좌우 상성 |
| [전력분석팀과 월간 회의](analysis.md) | 권한 표, 분석 기록·탭, 분석 활용도, 월간 5자 회의와 방침 효과 |
| [AI 연결](ai.md) | Gemini·Ollama 담당과 안전 장치 |
| [저장과 화면](save-and-ui.md) | 저장 형식, 화면 구성 |
| [화면 디자인](ui.md) | 화면 배치와 색, 미국 생활 종료 화면 |

## 설계 기록

기능을 들일 때의 설계와 실험 기록이다. 지금 동작과 수치는 위 명세가 원본이고, 설계 기록은 그 뒤의 조정을 반영하지 않았을 수 있다(각 문서 첫머리의 상태 줄 참고).

| 문서 | 내용 | 상태 | 관련 명세 |
| --- | --- | --- | --- |
| [경기 물리엔진 도입](../design/physics-engine.md) | 타구 물리·비행·구장 담장으로의 전환 설계(M0~M3) | 구현됨 | [경기 시뮬레이션](game-simulation.md) |
| [구장 자료](../design/park-data.md) | 30개 구장 담장 윤곽·고도의 출처와 합친 방법 | 구현됨 | [경기 시뮬레이션](game-simulation.md) |
| [수비 물리](../design/physics-fielding.md) | 야수가 타구에 닿는지로 안타·아웃 판정 | 구현됨 | [경기 시뮬레이션](game-simulation.md) |
| [안타 곡면](../design/physics-hit-surface.md) | 타구별 안타·장타 확률 표 | 폐기(수비·주루 물리로 대체) | — |
| [주루·송구 물리](../design/physics-running.md) | 장타, 추가 진루·송구 아웃, 태그업, 병살, 도루·견제 | 구현됨(진루사 조정은 명세) | [경기 시뮬레이션](game-simulation.md) |
| [바람](../design/physics-wind.md) | 풍향·옆바람 밀림·파울 처리 | 구현됨 | [경기 시뮬레이션](game-simulation.md) |
| [투구폼](../design/arm-slot.md) | 팔 각도별 구종 궁합·땅볼·좌우 상성 | 구현됨(배수 조정은 명세) | [선수와 성장](player.md) |
| [낯섦과 익숙함](../design/familiarity.md) | 같은 경기 대결 횟수·드문 유형·새 얼굴 | 구현됨 | [경기 시뮬레이션](game-simulation.md) |
| [누적 피로](../design/wear.md) | 시즌 동안 닳는 몸 상태 | 구현됨 | [선수와 성장](player.md) |
| [물리 분석 화면](../design/physics-analysis.md) | 타구값으로 만든 분석 탭 보기 | 구현됨 | [전력분석팀과 월간 회의](analysis.md) |

## 제품 전제

- 취미용, 한 사람이 쓴다. 저장 칸은 3개다.
- 글과 메뉴로 진행한다. 조작 실력이 필요한 장면은 없다.
- AI 없이도 끝까지 할 수 있다.
- 리그의 다른 선수는 전부 자동 생성한다.

## 구조

Vite + TypeScript + Vitest. 실행에 필요한 외부 라이브러리는 없다.

```
src/
  data/    구단, 이름 목록, 구장
  sim/     경기 시뮬레이션, 날씨
  career/  커리어 규칙 전부
  npc/     AI에게 맡기는 결정의 요청·검증·규칙 대체
  llm/     Gemini, Ollama, 담당 배정
  ui/      화면 (DOM)
```

## 지키는 규칙

- `sim`, `career`, `npc`, `llm`은 `document`, `window`, `localStorage`를 쓰지 않는다. DOM은 `ui`만 쓴다.
- `Math.random`을 쓰지 않는다. 시드에서 만든 난수를 쓴다. 같은 시드와 같은 선택이면 결과가 같다.
- 새 저장 필드는 선택 항목으로 더해 예전 저장도 읽히게 한다.
- 결과 순서가 바뀌면 골든 테스트([game-golden](../../tests/sim/game-golden.test.ts), [world-golden](../../tests/career/world-golden.test.ts))가 깨진다.
- 화면 테스트(`tests/ui`)는 모양까지 보지 않는다. 배치와 색은 브라우저에서 확인한다.

## 관련 조사

- [실제 MLB와의 차이](../audit/mlb-differences.md)

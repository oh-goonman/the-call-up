# 콜업 명세서

현재 코드가 하는 일을 주제별로 정리한 문서다. 숫자의 원본은 [rules.ts](../../src/career/rules.ts)이며, 문서와 코드가 다르면 코드가 맞다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [경기 시뮬레이션](game-simulation.md) | 타석 계산, 주루, 투수 교체, 날씨 |
| [시즌과 일정](season.md) | 리그 구성, 일정, 포스트시즌, 시상 |
| [선수와 성장](player.md) | 생성, 능력치, 스타일, 훈련, 피로, 부상, 포지션 |
| [로스터와 거래](roster.md) | 26인·40인, 옵션, IL, 웨이버, 트레이드, 룰5 |
| [계약과 돈](contracts.md) | 연봉, 협상, FA, QO, 구단 예산, 에이전트 |
| [하루 진행과 사람들](day-and-people.md) | 일정 목록, 면담, 요청, 평가, 소식 |
| [비시즌과 대회](offseason.md) | 20주 일정, 스프링캠프, 국제대회, AFL |
| [AI 연결](ai.md) | Gemini·Ollama 담당과 안전 장치 |
| [저장과 화면](save-and-ui.md) | 저장 형식, 화면 구성 |
| [화면 디자인](ui.md) | 새 화면 설계(구현 전)와 구현 순서 |

## 제품 전제

- 취미용, 한 사람이 쓴다. 저장 슬롯은 하나다.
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
- 화면은 자동 테스트가 없다. 브라우저에서 확인한다.

## 관련 조사

- [실제 MLB와의 차이](../audit/mlb-differences.md)
- [코드 감사](../audit/code-audit.md)

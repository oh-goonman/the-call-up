import { h } from './dom'

export type StepOpts = { min: number; max?: number; step?: number; disabled?: boolean }

/** 한 칸 올리거나 내린 값. 부동소수점 꼬리는 잘라 낸다 */
export function stepValue(text: string, dir: 1 | -1, { min, max = Infinity, step = 1 }: StepOpts): string {
  const n = (Number(text) || 0) + dir * step
  return String(Number(Math.min(Math.max(n, min), max).toFixed(4)))
}

/** 숫자 입력. fieldset이라 disabled 하나로 버튼까지 꺼진다 */
export function stepper(label: string, value: string | number, opts: StepOpts, on: (v: string) => void): HTMLFieldSetElement {
  const step = (dir: 1 | -1) => { input.value = stepValue(input.value, dir, opts); on(input.value) }
  const input = h('input', { type: 'text', inputMode: (opts.step ?? 1) < 1 ? 'decimal' : 'numeric', autocomplete: 'off', value, 'aria-label': label,
    oninput: () => {
      const clean = input.value.replace(/[^\d.]/g, '')
      if (clean !== input.value) input.value = clean
      on(clean)
    },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault(); step(e.key === 'ArrowUp' ? 1 : -1)
    },
  }) as HTMLInputElement
  const button = (text: string, dir: 1 | -1) => h('button', { type: 'button', tabindex: '-1', 'aria-label': `${label} ${dir > 0 ? '올리기' : '내리기'}`, onclick: () => step(dir) }, text)
  return h('fieldset', { className: 'stepper', disabled: opts.disabled }, button('−', -1), input, button('+', 1)) as HTMLFieldSetElement
}

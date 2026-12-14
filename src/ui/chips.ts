import { h } from './dom'

export const chipRow = (chips: { title: string; label: string; tone: string }[]): HTMLElement | null =>
  chips.length ? h('p', { className: 'chips' }, ...chips.map(c => h('span', {}, c.title, h('span', { className: `form-chip ${c.tone}` }, c.label)))) : null

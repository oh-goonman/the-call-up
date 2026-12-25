// 같은 속성끼리 모으면 gzip의 짧은 참조 범위 안에 비슷한 값이 많이 들어간다.
// 행마다 속성 순서까지 보존해야 이어하기 이후의 직렬화가 원본과 같다.
type Columns = { names: string[]; layouts: number[][]; shape: number[]; values: unknown[][] }

/** 선택 속성이 다른 행도 같은 열을 공유한다. 없는 속성은 칸을 쓰지 않는다. */
export function packRows(rows: Record<string, unknown>[]): Columns {
  const names: string[] = [], layouts: number[][] = [], shape: number[] = [], values: unknown[][] = []
  const shapes = new Map<string, number>()
  for (const row of rows) {
    const keys = Object.keys(row).filter(k => row[k] !== undefined)
    const signature = keys.join('\0')
    let at = shapes.get(signature)
    if (at === undefined) {
      at = layouts.length
      shapes.set(signature, at)
      layouts.push(keys.map(k => {
        const index = names.indexOf(k)
        if (index >= 0) return index
        values.push([])
        return names.push(k) - 1
      }))
    }
    shape.push(at)
    for (const col of layouts[at]) values[col].push(row[names[col]])
  }
  return { names, layouts, shape, values }
}

/** 행 모양에 등장하는 열만 한 칸씩 소비한다. */
export function unpackRows({ names, layouts, shape, values }: Columns): Record<string, unknown>[] {
  const next = names.map(() => 0)
  return shape.map(i => Object.fromEntries(layouts[i].map(col => [names[col], values[col][next[col]++]])))
}

// 타구 분포는 긴 소수 다섯 개다. 반올림하면 이어하기 뒤 난수 판정이 달라져 원래 64비트를 보존한다.
const DIST = ['GB', 'LD', 'FB', 'PU', 'pull']
const WIDTH = Float64Array.BYTES_PER_ELEMENT

/** 실수의 같은 자리 바이트끼리 모아 gzip이 반복을 찾기 쉽게 한다. */
export function packDist(players: Columns): string | undefined {
  const col = players.names.indexOf('dist'), values = players.values[col] as Record<string, number>[]
  if (!values || !values.every(x => Object.keys(x).join() === DIST.join())) return
  const count = values.length * DIST.length, bytes = new Uint8Array(count * WIDTH)
  const view = new DataView(new ArrayBuffer(WIDTH))
  let i = 0
  for (const row of values) for (const k of DIST) {
    view.setFloat64(0, row[k])
    for (let j = 0; j < WIDTH; j++) bytes[count * j + i] = view.getUint8(j)
    i++
  }
  players.values[col] = []
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** 파일의 바이트 순서는 기기와 무관하게 고정한다. */
export function unpackDist(players: Columns, text: string): void {
  const bin = atob(text), count = players.shape.length * DIST.length
  if (bin.length !== count * WIDTH) throw Error('타구 분포 길이 오류')
  const view = new DataView(new ArrayBuffer(WIDTH))
  let i = 0
  players.values[players.names.indexOf('dist')] = players.shape.map(() => Object.fromEntries(DIST.map(k => {
    for (let j = 0; j < WIDTH; j++) view.setUint8(j, bin.charCodeAt(count * j + i))
    i++
    return [k, view.getFloat64(0)]
  })))
}

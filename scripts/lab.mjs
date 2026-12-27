// 밸런스 실험실: lab/*.ts를 한 번 묶은 뒤 워커 여러 개에 작업을 나눠 돌린다.
// 사용: npm run lab -- <실험> [--workers N] [--only a,b] [--max N] [--seed N] ...
// 실험 목록은 인자 없이 실행하면 나온다.
import { rm } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { build } from 'vite'

const root = resolve(import.meta.dirname, '..')
const outDir = resolve(root, `node_modules/.cache/lab/${process.pid}`)   // 실행마다 따로 묶어 동시에 돌려도 섞이지 않게

function parseArgs(argv) {
  const opts = {}, rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { rest.push(a); continue }
    const [k, v] = a.slice(2).split('=')
    if (v !== undefined) opts[k] = v
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) opts[k] = argv[++i]
    else opts[k] = 'true'
  }
  return { name: rest[0], opts }
}

const { name, opts } = parseArgs(process.argv.slice(2))
const t0 = performance.now()
await build({
  root, configFile: false, publicDir: false, logLevel: 'warn',
  build: {
    ssr: resolve(root, 'lab/index.ts'), outDir, emptyOutDir: true, sourcemap: true, minify: false,
    rollupOptions: { output: { entryFileNames: 'index.mjs' } },
  },
})
const bundle = pathToFileURL(resolve(outDir, 'index.mjs')).href
const lab = await import(bundle)

// 이 기계(8코어)의 짧은 측정에서 6개를 넘겨도 빨라지지 않았다(별도 프로세스도 같음, 원인 미확인). 기본은 6개
const workers = Math.max(1, Number(opts.workers ?? Math.min(6, availableParallelism())))
const pool = createPool(workers, bundle)
console.log(`묶기 ${((performance.now() - t0) / 1000).toFixed(1)}초 · 워커 ${workers}개`)
try {
  await lab.main(name, opts, pool)
} finally {
  await pool.close()
  if (opts.keep) console.log(`묶음 남김: ${outDir}`)   // 프로파일의 줄 번호를 묶음에서 찾을 때
  else await rm(outDir, { recursive: true, force: true })
}

/** 상주 워커 묶음. run(tasks)는 작업 순서대로 결과를 돌려준다(도착 순서와 무관하게) */
function createPool(n, url) {
  const idle = [], queue = [], pending = new Map()
  let nextId = 0
  const all = Array.from({ length: n }, () => {
    const w = new Worker(new URL('./lab-worker.mjs', import.meta.url), { workerData: { bundle: url } })
    w.on('message', ({ id, result, error }) => {
      const p = pending.get(id)
      pending.delete(id)
      if (error) p.reject(new Error(error)); else p.resolve(result)
      idle.push(w); pump()
    })
    w.on('error', e => { for (const p of pending.values()) p.reject(e); pending.clear() })
    idle.push(w)
    return w
  })
  function pump() {
    while (idle.length && queue.length) {
      const w = idle.pop(), job = queue.shift()
      pending.set(job.id, job)
      w.postMessage({ id: job.id, task: job.task })
    }
  }
  const one = task => new Promise((resolve, reject) => { queue.push({ id: nextId++, task, resolve, reject }); pump() })
  return {
    workers: n,
    run: tasks => Promise.all(tasks.map(one)),
    close: () => Promise.all(all.map(w => w.terminate())),
  }
}

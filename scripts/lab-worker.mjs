// 실험실 워커: 묶은 lab 모듈의 runTask로 작업 하나씩 계산해 돌려준다
import { parentPort, workerData } from 'node:worker_threads'

const lab = await import(workerData.bundle)
parentPort.on('message', async ({ id, task }) => {
  try {
    parentPort.postMessage({ id, result: await lab.runTask(task) })   // 커리어 진행 실험은 비동기다
  } catch (e) {
    parentPort.postMessage({ id, error: e instanceof Error ? e.stack ?? e.message : String(e) })
  }
})

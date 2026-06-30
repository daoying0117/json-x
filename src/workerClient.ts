import type { DiffResult, JsonRow, ParsedDocument } from './types'

const worker = new Worker(new URL('./json.worker.ts', import.meta.url), { type: 'module' })
let sequence = 0
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void }>()

worker.onmessage = ({ data }) => {
  const task = pending.get(data.id)
  if (!task) return
  pending.delete(data.id)
  data.error ? task.reject(new Error(data.error)) : task.resolve(data.result)
}

function call<T>(type: string, payload: unknown): Promise<T> {
  const id = ++sequence
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
    worker.postMessage({ id, type, payload })
  })
}

export const parseJson = (text: string) => call<ParsedDocument>('parse', { text })
export const compareJson = (left: JsonRow[], right: JsonRow[]) =>
  call<DiffResult>('compare', { left, right })

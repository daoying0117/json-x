/// <reference lib="webworker" />
import type { DiffResult, JsonRow, ParsedDocument } from './types'

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope

type Frame = { value: unknown; key: string; path: string; depth: number; parent: number }

function kindOf(value: unknown): JsonRow['kind'] {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value as JsonRow['kind']
}

function scalar(value: unknown, kind: JsonRow['kind']) {
  if (kind === 'string') return JSON.stringify(value)
  if (kind === 'null') return 'null'
  return String(value)
}

function flatten(root: unknown): JsonRow[] {
  const rows: JsonRow[] = []
  const stack: Array<Frame | { close: number }> = [{ value: root, key: '$', path: '$', depth: 0, parent: -1 }]
  while (stack.length) {
    const item = stack.pop()!
    if ('close' in item) {
      rows[item.close].end = rows.length - 1
      continue
    }
    const kind = kindOf(item.value)
    const container = kind === 'object' || kind === 'array'
    const entries = container ? Object.entries(item.value as Record<string, unknown>) : []
    const id = rows.length
    rows.push({
      id, parent: item.parent, depth: item.depth, path: item.path, key: item.key,
      value: container ? (kind === 'array' ? '[' : '{') : scalar(item.value, kind),
      kind, count: entries.length, end: id
    })
    if (container) {
      stack.push({ close: id })
      for (let i = entries.length - 1; i >= 0; i--) {
        const [key, value] = entries[i]
        const segment = kind === 'array' ? `[${key}]` : `.${key.replaceAll('.', '\\.')}`
        stack.push({ value, key, path: item.path + segment, depth: item.depth + 1, parent: id })
      }
    }
  }
  return rows
}

function parse(text: string): ParsedDocument {
  const started = performance.now()
  const value = JSON.parse(text)
  const rows = flatten(value)
  return {
    rows,
    parseMs: performance.now() - started,
    bytes: new Blob([text]).size,
    nodes: rows.length
  }
}

function compare(left: JsonRow[], right: JsonRow[]): DiffResult {
  const started = performance.now()
  const lm = new Map(left.map(row => [row.path, row]))
  const rm = new Map(right.map(row => [row.path, row]))
  const leftMarks: DiffResult['leftMarks'] = {}
  const rightMarks: DiffResult['rightMarks'] = {}
  let changed = 0, added = 0, removed = 0

  for (const [path, l] of lm) {
    const r = rm.get(path)
    if (!r || r.kind !== l.kind) {
      leftMarks[path] = 'removed'
      removed++
    } else if (l.kind !== 'object' && l.kind !== 'array' && l.value !== r.value) {
      leftMarks[path] = rightMarks[path] = 'changed'
      changed++
    }
  }
  for (const [path, r] of rm) {
    const l = lm.get(path)
    if (!l || l.kind !== r.kind) {
      rightMarks[path] = 'added'
      added++
    }
  }
  return {
    structureEqual: added === 0 && removed === 0,
    valueEqual: added === 0 && removed === 0 && changed === 0,
    changed, added, removed, leftMarks, rightMarks,
    compareMs: performance.now() - started
  }
}

ctx.onmessage = (event: MessageEvent) => {
  const { id, type, payload } = event.data
  try {
    const result = type === 'parse'
      ? parse(payload.text)
      : compare(payload.left, payload.right)
    ctx.postMessage({ id, result })
  } catch (error) {
    ctx.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
}

export {}

export type JsonRow = {
  id: number
  parent: number
  depth: number
  path: string
  key: string
  value: string
  kind: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'
  count: number
  end: number
}

export type ParsedDocument = {
  rows: JsonRow[]
  parseMs: number
  bytes: number
  nodes: number
}

export type DiffResult = {
  structureEqual: boolean
  valueEqual: boolean
  changed: number
  added: number
  removed: number
  leftMarks: Record<string, 'changed' | 'removed'>
  rightMarks: Record<string, 'changed' | 'added'>
  compareMs: number
}

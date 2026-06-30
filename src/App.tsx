import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Braces, Check, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown,
  CircleAlert, ClipboardPaste, FileJson, Filter, FolderOpen, MoveDown, Play, Search, Upload, X
} from 'lucide-react'
import { compareJson, parseJson } from './workerClient'
import type { DiffResult, JsonRow, ParsedDocument } from './types'

const ROW_HEIGHT = 26
const OVERSCAN = 12
type DiffKind = 'changed' | 'added' | 'removed'

function formatBytes(value: number) {
  if (!value) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), 3)
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`
}

function displayKey(row: JsonRow) {
  if (row.path === '$') return ''
  return /^\d+$/.test(row.key) ? <span className="index-key">{row.key}</span> : <><span className="key">"{row.key}"</span><span className="punct">: </span></>
}

function TreeRow({
  row, collapsed, mark, toggle
}: {
  row: JsonRow
  collapsed: boolean
  mark?: 'changed' | 'added' | 'removed'
  toggle: (id: number) => void
}) {
  const container = row.kind === 'object' || row.kind === 'array'
  const closing = row.kind === 'array' ? ']' : '}'
  return (
    <div className={`tree-row ${mark ?? ''}`} style={{ paddingLeft: row.depth * 18 + 10 }}>
      <span className="line-no">{row.id + 1}</span>
      <button className={`fold ${container ? '' : 'hidden'}`} onClick={() => toggle(row.id)} tabIndex={-1}>
        {collapsed ? <ChevronRight /> : <ChevronDown />}
      </button>
      {displayKey(row)}
      {container ? (
        <>
          <span className="punct">{row.value}</span>
          {collapsed && <span className="collapsed-value"> … {row.count} 项 … {closing}</span>}
        </>
      ) : (
        <span className={`value ${row.kind}`}>{row.value}</span>
      )}
      {mark && <span className="diff-label">{mark === 'changed' ? '修改' : mark === 'added' ? '新增' : '删除'}</span>}
    </div>
  )
}

function JsonPane({
  side, document, collapsed, marks, filters, navigatePath, navigateToken, onToggle, onOpen, onPaste, scrollTop, onScroll
}: {
  side: 'left' | 'right'
  document: ParsedDocument | null
  collapsed: Set<number>
  marks?: Record<string, 'changed' | 'added' | 'removed'>
  filters: Set<DiffKind>
  navigatePath: string
  navigateToken: number
  onToggle: (id: number) => void
  onOpen: (file: File) => void
  onPaste: (text: string) => void
  scrollTop: number
  onScroll: (top: number) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(600)
  const visibleRows = useMemo(() => {
    if (!document) return []
    const hiddenUntil: number[] = []
    let allowed: Set<number> | null = null
    if (filters.size && marks) {
      allowed = new Set<number>()
      for (const row of document.rows) {
        const mark = marks[row.path]
        if (mark && filters.has(mark)) {
          let current: JsonRow | undefined = row
          while (current) {
            allowed.add(current.id)
            current = current.parent >= 0 ? document.rows[current.parent] : undefined
          }
        }
      }
    }
    return document.rows.filter(row => {
      while (hiddenUntil.length && row.id > hiddenUntil.at(-1)!) hiddenUntil.pop()
      if (hiddenUntil.length) return false
      if (collapsed.has(row.id)) hiddenUntil.push(row.end)
      return !allowed || allowed.has(row.id)
    })
  }, [document, collapsed, filters, marks])

  useEffect(() => {
    if (!viewport.current) return
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (viewport.current && Math.abs(viewport.current.scrollTop - scrollTop) > 2) {
      viewport.current.scrollTop = scrollTop
    }
  }, [scrollTop])

  useEffect(() => {
    if (!navigatePath || !viewport.current) return
    const index = visibleRows.findIndex(row => row.path === navigatePath)
    if (index >= 0) {
      const top = Math.max(0, index * ROW_HEIGHT - viewport.current.clientHeight / 2)
      viewport.current.scrollTop = top
      onScroll(top)
    }
  }, [navigatePath, navigateToken])

  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const count = Math.ceil(height / ROW_HEIGHT) + OVERSCAN * 2
  const slice = visibleRows.slice(start, start + count)

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) onPaste(text)
    } catch {
      viewport.current?.focus()
    }
  }

  return (
    <section
      className="pane"
      tabIndex={0}
      onClick={event => event.currentTarget.focus()}
      onPaste={event => {
        const text = event.clipboardData.getData('text/plain')
        if (text.trim()) {
          event.preventDefault()
          onPaste(text)
        }
      }}
      aria-label={`${side === 'left' ? '左侧' : '右侧'} JSON 粘贴区域`}
    >
      <header className="pane-header">
        <div className="pane-title"><FileJson />{side === 'left' ? '左侧 JSON' : '右侧 JSON'}</div>
        <span className="file-meta">{document ? `${formatBytes(document.bytes)} · ${document.nodes.toLocaleString()} 节点` : '尚未载入'}</span>
        <button className="paste-action" onClick={pasteFromClipboard} title="从剪贴板粘贴 JSON">
          <ClipboardPaste />粘贴
        </button>
        <label className="icon-action" title="打开 JSON 文件">
          <FolderOpen /><input type="file" accept=".json,application/json" onChange={e => e.target.files?.[0] && onOpen(e.target.files[0])} />
        </label>
      </header>
      <div
        className="tree-viewport"
        ref={viewport}
        onScroll={event => onScroll(event.currentTarget.scrollTop)}
      >
        {!document ? (
          <div className="empty">
            <Braces />
            <strong>点击此处，直接粘贴 JSON</strong>
            <span>支持 Ctrl/⌘ + V，也可以使用上方“粘贴”按钮</span>
          </div>
        ) : (
          <div style={{ height: visibleRows.length * ROW_HEIGHT, position: 'relative' }}>
            <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
              {slice.map(row => <TreeRow key={row.id} row={row} collapsed={collapsed.has(row.id)} mark={marks?.[row.path]} toggle={onToggle} />)}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export function App() {
  const [left, setLeft] = useState<ParsedDocument | null>(null)
  const [right, setRight] = useState<ParsedDocument | null>(null)
  const [diff, setDiff] = useState<DiffResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leftCollapsed, setLeftCollapsed] = useState(new Set<number>())
  const [rightCollapsed, setRightCollapsed] = useState(new Set<number>())
  const [sync, setSync] = useState(true)
  const [leftScroll, setLeftScroll] = useState(0)
  const [rightScroll, setRightScroll] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Set<DiffKind>>(new Set())
  const [diffCursor, setDiffCursor] = useState(-1)
  const [navigatePath, setNavigatePath] = useState('')
  const [navigateToken, setNavigateToken] = useState(0)

  const loadText = useCallback(async (side: 'left' | 'right', text: string) => {
    setBusy(true); setError(''); setDiff(null); setDiffCursor(-1); setNavigatePath('')
    try {
      const parsed = await parseJson(text)
      side === 'left' ? setLeft(parsed) : setRight(parsed)
      side === 'left' ? setLeftCollapsed(new Set()) : setRightCollapsed(new Set())
    } catch (e) {
      setError(`${side === 'left' ? '左侧' : '右侧'}解析失败：${(e as Error).message}`)
    } finally { setBusy(false) }
  }, [])

  const openFile = async (side: 'left' | 'right', file: File) => loadText(side, await file.text())

  const runCompare = async () => {
    if (!left || !right) return setError('请先载入左右两侧 JSON')
    setBusy(true); setError('')
    try {
      setDiff(await compareJson(left.rows, right.rows))
      setDiffCursor(-1)
      setNavigatePath('')
    }
    catch (e) { setError(`对比失败：${(e as Error).message}`) }
    finally { setBusy(false) }
  }

  const toggle = (side: 'left' | 'right', id: number) => {
    const setter = side === 'left' ? setLeftCollapsed : setRightCollapsed
    setter(current => {
      const next = new Set(current)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const collapseAll = () => {
    const getContainers = (doc: ParsedDocument | null) => new Set(doc?.rows.filter(r => r.kind === 'object' || r.kind === 'array').map(r => r.id) ?? [])
    setLeftCollapsed(getContainers(left)); setRightCollapsed(getContainers(right))
  }
  const expandAll = () => { setLeftCollapsed(new Set()); setRightCollapsed(new Set()) }
  const handleScroll = (side: 'left' | 'right', top: number) => {
    if (side === 'left') setLeftScroll(top); else setRightScroll(top)
    if (sync) side === 'left' ? setRightScroll(top) : setLeftScroll(top)
  }

  const toggleFilter = (kind: DiffKind) => {
    setFilters(current => {
      const next = new Set(current)
      next.has(kind) ? next.delete(kind) : next.add(kind)
      return next
    })
    setDiffCursor(-1)
  }

  const goToNextDiff = () => {
    if (!diff || !left || !right) return
    const leftOrder = new Map(left.rows.map((row, index) => [row.path, index]))
    const rightOrder = new Map(right.rows.map((row, index) => [row.path, index]))
    const paths = Array.from(new Set([
      ...Object.entries(diff.leftMarks),
      ...Object.entries(diff.rightMarks)
    ].filter(([, kind]) => !filters.size || filters.has(kind)).map(([path]) => path)))
      .sort((a, b) => {
        const aOrder = leftOrder.get(a) ?? rightOrder.get(a) ?? Number.MAX_SAFE_INTEGER
        const bOrder = leftOrder.get(b) ?? rightOrder.get(b) ?? Number.MAX_SAFE_INTEGER
        return aOrder - bOrder
      })
    if (!paths.length) return
    const next = Math.min(diffCursor + 1, paths.length - 1)
    setDiffCursor(next)
    setNavigatePath(paths[next])
    setNavigateToken(value => value + 1)
  }

  const totalNodes = (left?.nodes ?? 0) + (right?.nodes ?? 0)

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand"><Braces /><span>JSON-X</span><small>FAST VIEWER</small></div>
        <div className="toolbar">
          <label className="tool-button"><Upload />导入左侧<input type="file" accept=".json" onChange={e => e.target.files?.[0] && openFile('left', e.target.files[0])} /></label>
          <label className="tool-button"><Upload />导入右侧<input type="file" accept=".json" onChange={e => e.target.files?.[0] && openFile('right', e.target.files[0])} /></label>
          <span className="divider" />
          <button className="tool-button" onClick={expandAll}><ChevronsUpDown />全部展开</button>
          <button className="tool-button" onClick={collapseAll}><ChevronsDownUp />全部折叠</button>
          <button className="primary" onClick={runCompare} disabled={busy}><Play />{busy ? '处理中…' : '开始对比'}</button>
        </div>
        <div className="search"><Search /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索路径或值 (Ctrl+F)" /><kbd>⌘F</kbd></div>
      </header>

      <div className="result-strip">
        <div className={`result-item ${diff?.structureEqual ? 'success' : diff ? 'danger' : ''}`}>
          {diff?.structureEqual ? <Check /> : <CircleAlert />}
          <div><span>结构</span><strong>{diff ? (diff.structureEqual ? '结构一致' : `${diff.added + diff.removed} 处结构差异`) : '等待对比'}</strong></div>
        </div>
        <div className="result-divider" />
        <div className={`result-item ${diff?.valueEqual ? 'success' : diff ? 'warning' : ''}`}>
          {diff?.valueEqual ? <Check /> : <Braces />}
          <div><span>内容</span><strong>{diff ? (diff.valueEqual ? '内容一致' : `${diff.changed} 处值差异`) : '等待对比'}</strong></div>
        </div>
        <div className="diff-tools">
          <span className="filter-label"><Filter />过滤</span>
          <button className={filters.has('added') ? 'active added' : 'added'} onClick={() => toggleFilter('added')}>新增</button>
          <button className={filters.has('removed') ? 'active removed' : 'removed'} onClick={() => toggleFilter('removed')}>删除</button>
          <button className={filters.has('changed') ? 'active changed' : 'changed'} onClick={() => toggleFilter('changed')}>修改</button>
          <button className="next-diff" onClick={goToNextDiff} disabled={!diff}><MoveDown />下一个差异</button>
        </div>
        <label className="sync"><input type="checkbox" checked={sync} onChange={e => setSync(e.target.checked)} /><span><Check /></span>同步滚动</label>
      </div>

      {error && <div className="error-banner"><CircleAlert />{error}<button onClick={() => setError('')}><X /></button></div>}

      <div className="workspace">
        <JsonPane side="left" document={left} collapsed={leftCollapsed} marks={diff?.leftMarks} filters={filters} navigatePath={navigatePath} navigateToken={navigateToken} onToggle={id => toggle('left', id)} onOpen={file => openFile('left', file)} onPaste={text => loadText('left', text)} scrollTop={leftScroll} onScroll={top => handleScroll('left', top)} />
        <JsonPane side="right" document={right} collapsed={rightCollapsed} marks={diff?.rightMarks} filters={filters} navigatePath={navigatePath} navigateToken={navigateToken} onToggle={id => toggle('right', id)} onOpen={file => openFile('right', file)} onPaste={text => loadText('right', text)} scrollTop={rightScroll} onScroll={top => handleScroll('right', top)} />
      </div>

      <footer className="statusbar">
        <span className="healthy"><Check />Worker 就绪</span>
        <span>解析 {(left?.parseMs ?? 0).toFixed(1)} / {(right?.parseMs ?? 0).toFixed(1)} ms</span>
        <span>{totalNodes.toLocaleString()} 节点</span>
        <span>文件 左 {formatBytes(left?.bytes ?? 0)} · 右 {formatBytes(right?.bytes ?? 0)}</span>
        <span className="spacer" />
        {diff && <><span>对比 {diff.compareMs.toFixed(1)} ms</span><span className="warning-text">修改 {diff.changed}</span><span className="success-text">新增 {diff.added}</span><span className="danger-text">删除 {diff.removed}</span></>}
      </footer>
    </main>
  )
}

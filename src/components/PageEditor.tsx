import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { renderPageFit } from '../lib/pdf'

/** Positions are fractions (0–1) of the page as displayed, measured from the top-left. */
export type Box = { x: number; y: number; w: number; h: number }
export type EditorItem<T = any> = Box & { id: number; page: number; data: T }

let seq = 1
export const newId = () => seq++

type Props<T> = {
  doc: PDFDocumentProxy
  page: number
  setPage: (p: number) => void
  items: EditorItem<T>[]
  setItems: (fn: (items: EditorItem<T>[]) => EditorItem<T>[]) => void
  selected: number | null
  setSelected: (id: number | null) => void
  render: (item: EditorItem<T>, scalePx: number) => ReactNode
  /** Called when the user taps empty page space (fractions). Return an item to add it. */
  onPlace?: (x: number, y: number) => EditorItem<T> | null
  /** Freehand mode: the user draws, and gets the stroke in page fractions. */
  onDraw?: (points: [number, number][]) => void
  keepAspect?: (item: EditorItem<T>) => boolean
}

export function PageEditor<T>({ doc, page, setPage, items, setItems, selected, setSelected, render, onPlace, onDraw, keepAspect }: Props<T>) {
  const stage = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0, ptW: 1 })
  const [stroke, setStroke] = useState<[number, number][] | null>(null)
  const drag = useRef<{ id: number; mode: 'move' | 'resize'; sx: number; sy: number; box: Box } | null>(null)

  useEffect(() => {
    let ok = true
    ;(async () => {
      const pg = await doc.getPage(page + 1)
      const avail = Math.min(820, (stage.current?.parentElement?.clientWidth ?? 820) - 4)
      const c = await renderPageFit(pg, avail)
      const v = pg.getViewport({ scale: 1 })
      const w = avail, h = (avail * v.height) / v.width
      c.style.width = `${w}px`; c.style.height = `${h}px`
      if (!ok || !stage.current) return
      stage.current.querySelector('canvas')?.remove()
      stage.current.prepend(c)
      setSize({ w, h, ptW: v.width })
    })()
    return () => { ok = false }
  }, [doc, page])

  const frac = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as [number, number]
  }

  const onDown = (e: React.PointerEvent) => {
    if (e.target !== stage.current && !(e.target as HTMLElement).matches('canvas')) return
    setSelected(null)
    if (onDraw) { (e.target as HTMLElement).setPointerCapture(e.pointerId); setStroke([frac(e)]); return }
    if (onPlace) {
      const [x, y] = frac(e)
      const it = onPlace(x, y)
      if (it) { setItems(list => [...list, it]); setSelected(it.id) }
    }
  }
  const onMove = (e: React.PointerEvent) => {
    if (stroke) { setStroke(s => s && [...s, frac(e)]); return }
    const d = drag.current
    if (!d) return
    const [fx, fy] = frac(e)
    const dx = fx - d.sx, dy = fy - d.sy
    setItems(list => list.map(it => {
      if (it.id !== d.id) return it
      if (d.mode === 'move') return { ...it, x: Math.min(1 - d.box.w, Math.max(0, d.box.x + dx)), y: Math.min(1 - d.box.h, Math.max(0, d.box.y + dy)) }
      let w = Math.max(0.01, d.box.w + dx), h = Math.max(0.01, d.box.h + dy)
      if (keepAspect?.(it)) h = (w * d.box.h) / d.box.w
      return { ...it, w: Math.min(w, 1 - it.x), h: Math.min(h, 1 - it.y) }
    }))
  }
  const onUp = () => {
    if (stroke && stroke.length > 1) onDraw?.(stroke)
    setStroke(null)
    drag.current = null
  }
  const start = (e: React.PointerEvent, it: EditorItem<T>, mode: 'move' | 'resize') => {
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setSelected(it.id)
    const [sx, sy] = frac(e)
    drag.current = { id: it.id, mode, sx, sy, box: { x: it.x, y: it.y, w: it.w, h: it.h } }
  }

  const scalePx = size.w / size.ptW // CSS px per PDF point
  return (
    <div>
      <div className="pager">
        <button className="btn btn-sm btn-outline" disabled={page <= 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
        Page {page + 1} of {doc.numPages}
        <button className="btn btn-sm btn-outline" disabled={page >= doc.numPages - 1} onClick={() => setPage(page + 1)}>Next ›</button>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div ref={stage} className="page-stage" style={{ cursor: onDraw ? 'crosshair' : onPlace ? 'copy' : 'default', width: size.w || undefined, height: size.h || undefined }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          {items.filter(it => it.page === page).map(it => (
            <div key={it.id} className={`overlay-item ${selected === it.id ? 'sel' : ''}`}
              style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${it.w * 100}%`, height: `${it.h * 100}%` }}
              onPointerDown={e => start(e, it, 'move')} onPointerMove={onMove} onPointerUp={onUp}>
              {render(it, scalePx)}
              {selected === it.id && <>
                <button className="del" aria-label="Delete" onPointerDown={e => e.stopPropagation()} onClick={() => { setItems(l => l.filter(x => x.id !== it.id)); setSelected(null) }}>×</button>
                <div className="handle" onPointerDown={e => start(e, it, 'resize')} />
              </>}
            </div>
          ))}
          {stroke && <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} viewBox="0 0 1 1" preserveAspectRatio="none">
            <polyline points={stroke.map(p => p.join(',')).join(' ')} fill="none" stroke="#1F6FD1" strokeWidth={0.004} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
          </svg>}
        </div>
      </div>
    </div>
  )
}

/** Turn display fractions into PDF coordinates for one page (handles rotated pages). */
export function itemRect(item: Box, W: number, H: number) {
  return { left: item.x * W, top: item.y * H, width: item.w * W, height: item.h * H, bottom: H - (item.y + item.h) * H }
}

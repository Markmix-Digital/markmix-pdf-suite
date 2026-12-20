import type { EditorItem } from './PageEditor'
import { LINE, TEXT_FONT, type EditData } from '../lib/applyItems'

export function ItemView({ item, scalePx }: { item: EditorItem<EditData>; scalePx: number }) {
  const d = item.data
  const full = { width: '100%', height: '100%', display: 'block' } as const
  switch (d.kind) {
    case 'text':
      return <div style={{ font: `${d.bold ? 'bold ' : ''}${d.size * scalePx}px ${TEXT_FONT}`, lineHeight: LINE, color: d.color, whiteSpace: 'pre', padding: '0 1px', overflow: 'hidden', ...full }}>{d.text}</div>
    case 'image':
      return <img src={d.png} alt="" draggable={false} style={{ ...full, objectFit: 'fill', pointerEvents: 'none' }} />
    case 'rect':
      return <div style={{ ...full, border: `${Math.max(1, d.width * scalePx)}px solid ${d.stroke}`, background: d.fill ?? 'transparent' }} />
    case 'ellipse':
      return <div style={{ ...full, borderRadius: '50%', border: `${Math.max(1, d.width * scalePx)}px solid ${d.stroke}`, background: d.fill ?? 'transparent' }} />
    case 'highlight':
      return <div style={{ ...full, background: d.color, opacity: 0.35 }} />
    case 'whiteout':
      return <div style={{ ...full, background: '#fff' }} />
    case 'redact':
      return <div style={{ ...full, background: '#000' }} />
    case 'draw':
      return (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" style={{ ...full, overflow: 'visible' }}>
          <polyline points={d.points.map(p => p.join(',')).join(' ')} fill="none" stroke={d.color} vectorEffect="non-scaling-stroke" strokeWidth={Math.max(1, d.width * scalePx)} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'field':
      return <div style={{ ...full, background: 'rgba(79,43,217,.12)', fontSize: 11, color: 'var(--brand)', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>{d.field === 'checkbox' ? '☐' : d.name}</div>
  }
}

/** Convert a freehand stroke (page fractions) into an item whose points are relative to its own box. */
export function strokeToItem(points: [number, number][], page: number, id: number, color: string, width: number): EditorItem<EditData> {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  const w = Math.max(0.005, Math.max(...xs) - x), h = Math.max(0.005, Math.max(...ys) - y)
  return { id, page, x, y, w, h, data: { kind: 'draw', color, width, points: points.map(([px, py]) => [(px - x) / w, (py - y) / h]) } }
}

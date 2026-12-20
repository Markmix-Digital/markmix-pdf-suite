import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { renderPageFit } from '../lib/pdf'

/** Lazily renders one page thumbnail when it scrolls into view. */
export function PageThumb({ doc, index, rotate = 0, width = 110 }: { doc: PDFDocumentProxy; index: number; rotate?: number; width?: number }) {
  const holder = useRef<HTMLDivElement>(null)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    let cancelled = false
    const el = holder.current
    if (!el) return
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      const page = await doc.getPage(index + 1)
      const c = await renderPageFit(page, width)
      c.style.width = `${width}px`
      if (!cancelled) setCanvas(c)
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => { cancelled = true; io.disconnect() }
  }, [doc, index, width])
  useEffect(() => {
    const el = holder.current
    if (el && canvas) { el.innerHTML = ''; el.appendChild(canvas) }
  }, [canvas])
  return (
    <div style={{ minHeight: 120, display: 'grid', placeItems: 'center' }}>
      <div ref={holder} style={{ transform: `rotate(${rotate}deg)`, transition: 'transform .2s' }} />
    </div>
  )
}

export function PdfThumbs({ doc, selected, onToggle, footer }: {
  doc: PDFDocumentProxy
  selected?: Set<number>
  onToggle?: (i: number) => void
  footer?: (i: number) => ReactNode
}) {
  return (
    <div className="thumbs">
      {Array.from({ length: doc.numPages }, (_, i) => (
        <div key={i} className={`thumb ${selected?.has(i) ? 'sel' : ''}`} onClick={() => onToggle?.(i)} style={{ cursor: onToggle ? 'pointer' : undefined }}>
          <PageThumb doc={doc} index={i} />
          <div>Page {i + 1}</div>
          {footer?.(i)}
        </div>
      ))}
    </div>
  )
}

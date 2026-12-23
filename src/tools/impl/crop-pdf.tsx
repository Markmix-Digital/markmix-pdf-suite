import { useEffect, useRef, useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { baseName, pdfBlob } from '../../lib/files'
import { renderPageFit } from '../../lib/pdf'
import { displaySize, mm, toMedia } from '../../lib/pdfdraw'

type M = { top: number; right: number; bottom: number; left: number }

export default function CropPdf() {
  const pdf = usePdf()
  const job = useJob()
  const [m, setM] = useState<M>({ top: 10, right: 10, bottom: 10, left: 10 })
  const [scope, setScope] = useState<'all' | 'one'>('all')
  const [pageNo, setPageNo] = useState(1)
  const [pt, setPt] = useState<{ w: number; h: number } | null>(null)
  const holder = useRef<HTMLDivElement>(null)
  const width = 360

  useEffect(() => {
    if (!pdf.doc) return
    let ok = true
    pdf.doc.getPage(pageNo).then(async page => {
      const v = page.getViewport({ scale: 1 })
      const c = await renderPageFit(page, width)
      c.style.width = `${width}px`
      if (!ok || !holder.current) return
      holder.current.querySelector('canvas')?.remove()
      holder.current.prepend(c)
      setPt({ w: v.width, h: v.height })
    })
    return () => { ok = false }
  }, [pdf.doc, pageNo])

  const save = () => job.run(async p => {
    p(0.1, 'Reading the PDF…'); await tick()
    const doc = await PDFDocument.load(pdf.bytes!)
    p(0.35, 'Cropping the pages…'); await tick()
    doc.getPages().forEach((pg, i) => {
      if (scope === 'one' && i !== pageNo - 1) return
      const { width: W, height: H } = displaySize(pg)
      const l = mm(m.left), r = mm(m.right), t = mm(m.top), b = mm(m.bottom)
      if (l + r >= W || t + b >= H) throw new Error('The margins are bigger than the page.')
      const a = toMedia(pg, l, b), c = toMedia(pg, W - r, H - t)
      const x = Math.min(a.x, c.x), y = Math.min(a.y, c.y)
      const w = Math.abs(c.x - a.x), h = Math.abs(c.y - a.y)
      pg.setMediaBox(x, y, w, h)
      pg.setCropBox(x, y, w, h)
    })
    p(0.6, 'Saving the new PDF…'); await tick()
    return [{ name: `${baseName(pdf.file!.name)}-cropped.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear() }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => pdf.load(f[0])} /><ErrorNote error={pdf.error} /></div>
  const px = pt ? width / pt.w : 1
  const field = (k: keyof M, label: string) => (
    <label className="field">{label} (mm)<input className="input" type="number" min={0} value={m[k]} onChange={e => setM({ ...m, [k]: Math.max(0, +e.target.value || 0) })} /></label>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="grid-2">{field('top', 'Top')}{field('bottom', 'Bottom')}{field('left', 'Left')}{field('right', 'Right')}</div>
        <div className="seg">
          <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>All pages</button>
          <button className={scope === 'one' ? 'on' : ''} onClick={() => setScope('one')}>Only this page</button>
        </div>
        <ErrorNote error={job.error} />
        <div className="row"><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={save}>Crop PDF</button><button className="btn btn-outline" onClick={pdf.clear}>Choose another file</button></div>
      </div>
      {job.busy && <Progress />}
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="pager">
          <button className="btn btn-sm btn-outline" disabled={pageNo <= 1} onClick={() => setPageNo(p => p - 1)}>‹</button>
          Page {pageNo} of {pdf.doc.numPages}
          <button className="btn btn-sm btn-outline" disabled={pageNo >= pdf.doc.numPages} onClick={() => setPageNo(p => p + 1)}>›</button>
        </div>
        <div ref={holder} className="page-stage">
          {pt && <div style={{
            position: 'absolute', left: mm(m.left) * px, top: mm(m.top) * px, right: mm(m.right) * px, bottom: mm(m.bottom) * px,
            outline: '2px solid var(--brand)', boxShadow: '0 0 0 9999px rgba(15,11,31,.45)', pointerEvents: 'none'
          }} />}
        </div>
        <div className="status">The shaded area will be cut off.</div>
      </div>
    </div>
  )
}

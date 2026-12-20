import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Search } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { PageEditor, newId, type EditorItem } from '../../components/PageEditor'
import { ItemView } from '../../components/ItemView'
import type { EditData } from '../../lib/applyItems'
import { baseName, canvasToBlob, pdfBlob } from '../../lib/files'
import { renderPage } from '../../lib/pdf'

export default function RedactPdf() {
  const pdf = usePdf()
  const job = useJob()
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<EditorItem<EditData>[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [term, setTerm] = useState('')
  const [found, setFound] = useState<number | null>(null)

  // Find every place a word or number appears and cover it.
  const searchAll = async () => {
    if (!pdf.doc || !term.trim()) return
    const q = term.trim().toLowerCase()
    const add: EditorItem<EditData>[] = []
    for (let p = 0; p < pdf.doc.numPages; p++) {
      const pg = await pdf.doc.getPage(p + 1)
      const v = pg.getViewport({ scale: 1 })
      const tc = await pg.getTextContent()
      for (const it of tc.items as any[]) {
        const s: string = it.str ?? ''
        let i = s.toLowerCase().indexOf(q)
        while (i >= 0) {
          const [a, b, , d, e, f] = it.transform
          const fs = Math.hypot(a, b) || Math.abs(d)
          const charW = it.width / Math.max(1, s.length)
          const [x1, y1] = v.convertToViewportPoint(e + charW * i, f - fs * 0.25)
          const [x2, y2] = v.convertToViewportPoint(e + charW * (i + q.length), f + fs * 0.95)
          const x = Math.min(x1, x2), y = Math.min(y1, y2)
          add.push({ id: newId(), page: p, x: x / v.width - 0.002, y: y / v.height - 0.002, w: Math.abs(x2 - x1) / v.width + 0.004, h: Math.abs(y2 - y1) / v.height + 0.004, data: { kind: 'redact' } })
          i = s.toLowerCase().indexOf(q, i + q.length)
        }
      }
    }
    setItems(l => [...l, ...add]); setFound(add.length)
  }

  // Redacted pages are rebuilt as images, so the hidden text is truly gone — not just covered.
  const apply = () => job.run(async p => {
    const src = await PDFDocument.load(pdf.bytes!)
    const out = await PDFDocument.create()
    const pagesWith = new Set(items.map(i => i.page))
    const n = src.getPageCount()
    for (let i = 0; i < n; i++) {
      p(i / n)
      if (!pagesWith.has(i)) { const [cp] = await out.copyPages(src, [i]); out.addPage(cp); continue }
      const pg = await pdf.doc!.getPage(i + 1)
      const v = pg.getViewport({ scale: 1 })
      const c = await renderPage(pg, 200 / 72)
      const g = c.getContext('2d')!
      g.fillStyle = '#000'
      for (const it of items.filter(x => x.page === i)) g.fillRect(it.x * c.width, it.y * c.height, it.w * c.width, it.h * c.height)
      const img = await out.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()))
      out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
    }
    out.setTitle(''); out.setAuthor(''); out.setSubject(''); out.setKeywords([]); out.setProducer('Markmix PDF Suite'); out.setCreator('Markmix PDF Suite')
    job.setNote(`${pagesWith.size} page(s) redacted. The covered content was permanently removed, and the file's hidden details (author, title) were cleared.`)
    return [{ name: `${baseName(pdf.file!.name)}-redacted.pdf`, blob: pdfBlob(await out.save()) }]
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); pdf.clear(); setItems([]) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => { setItems([]); setPage(0); pdf.load(f[0]) }} /><ErrorNote error={pdf.error} /></div>
  return (
    <div className="stack">
      <div className="panel stack" style={{ position: 'sticky', top: 66, zIndex: 4 }}>
        <div className="row">
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Find text to black out, e.g. a phone number" value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => e.key === 'Enter' && searchAll()} />
          <button className="btn btn-outline" onClick={searchAll}><Search size={17} /> Cover all</button>
          <button className="btn btn-danger" disabled={!items.length || job.busy} onClick={apply}>Apply redaction</button>
        </div>
        <div className="status">{found !== null ? `Found ${found} match(es). ` : ''}You can also tap anywhere on a page to add a black box, then drag and resize it. {items.length} box(es) so far.</div>
        <ErrorNote error={job.error} />
      </div>
      {job.busy && <Progress value={job.progress} />}
      <div className="panel">
        <PageEditor doc={pdf.doc} page={page} setPage={p => { setPage(p); setSel(null) }} items={items} setItems={setItems} selected={sel} setSelected={setSel}
          render={(it, s) => <ItemView item={it} scalePx={s} />}
          onPlace={(x, y): EditorItem<EditData> => ({ id: newId(), page, x, y, w: 0.2, h: 0.025, data: { kind: 'redact' } })} />
      </div>
    </div>
  )
}

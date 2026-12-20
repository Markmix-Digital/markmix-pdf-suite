import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { PdfThumbs } from '../../components/PdfThumbs'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { baseName, parseRanges, pdfBlob, type OutFile } from '../../lib/files'

type Mode = 'ranges' | 'every' | 'extract' | 'remove'

export default function SplitPdf() {
  const pdf = usePdf()
  const job = useJob()
  const [mode, setMode] = useState<Mode>('ranges')
  const [ranges, setRanges] = useState('1-2, 3-')
  const [sel, setSel] = useState<Set<number>>(new Set())

  const toggle = (i: number) => setSel(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  const total = pdf.doc?.numPages ?? 0

  const go = () => job.run(async p => {
    const src = await PDFDocument.load(pdf.bytes!)
    const name = baseName(pdf.file!.name)
    const make = async (idx: number[]) => {
      const d = await PDFDocument.create()
      ;(await d.copyPages(src, idx)).forEach(pg => d.addPage(pg))
      return pdfBlob(await d.save())
    }
    const out: OutFile[] = []
    if (mode === 'ranges') {
      const groups = parseRanges(ranges, total)
      for (let i = 0; i < groups.length; i++) {
        p(i / groups.length); await tick()
        const g = groups[i]
        out.push({ name: `${name}-pages-${g[0] + 1}${g.length > 1 ? `-${g[g.length - 1] + 1}` : ''}.pdf`, blob: await make(g) })
      }
    } else if (mode === 'every') {
      for (let i = 0; i < total; i++) {
        p(i / total); if (i % 5 === 0) await tick()
        out.push({ name: `${name}-page-${i + 1}.pdf`, blob: await make([i]) })
      }
    } else {
      const picked = [...sel].sort((a, b) => a - b)
      const idx = mode === 'extract' ? picked : src.getPageIndices().filter(i => !sel.has(i))
      if (!idx.length) throw new Error(mode === 'remove' ? 'You can’t remove every page.' : 'Select at least one page.')
      out.push({ name: `${name}-${mode === 'extract' ? 'extracted' : 'edited'}.pdf`, blob: await make(idx) })
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear(); setSel(new Set()) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => pdf.load(f[0])} /><ErrorNote error={pdf.error} /></div>

  return (
    <div className="stack">
      <div className="panel stack">
        <div className="status"><strong>{pdf.file?.name}</strong> · {total} pages</div>
        <div className="seg">
          {([['ranges', 'Split by ranges'], ['every', 'Every page'], ['extract', 'Extract pages'], ['remove', 'Remove pages']] as [Mode, string][]).map(([m, l]) =>
            <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{l}</button>)}
        </div>
        {mode === 'ranges' && <label className="field">Page ranges <span className="hint">Each range becomes its own PDF. Example: 1-3, 4, 5-</span>
          <input className="input" value={ranges} onChange={e => setRanges(e.target.value)} /></label>}
        {mode === 'every' && <div className="note">You'll get {total} separate PDFs, one per page, in a .zip.</div>}
        {(mode === 'extract' || mode === 'remove') && <div className="row">
          <div className="status">Tap pages to {mode === 'extract' ? 'keep' : 'remove'} · {sel.size} selected</div>
          <button className="btn btn-sm btn-outline" onClick={() => setSel(new Set(Array.from({ length: total }, (_, i) => i)))}>Select all</button>
          <button className="btn btn-sm btn-outline" onClick={() => setSel(new Set())}>Clear</button>
        </div>}
        <ErrorNote error={job.error} />
        <div className="row">
          <button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Split PDF</button>
          <button className="btn btn-outline" onClick={pdf.clear}>Choose another file</button>
        </div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
      {(mode === 'extract' || mode === 'remove') && <div className="panel"><PdfThumbs doc={pdf.doc} selected={sel} onToggle={toggle} /></div>}
    </div>
  )
}

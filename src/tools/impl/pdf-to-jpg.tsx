import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { baseName, canvasToBlob, parseRanges, type OutFile } from '../../lib/files'
import { renderPage } from '../../lib/pdf'

export default function PdfToJpg() {
  const pdf = usePdf()
  const job = useJob()
  const [fmt, setFmt] = useState<'jpg' | 'png'>('jpg')
  const [dpi, setDpi] = useState(150)
  const [pages, setPages] = useState('')

  const go = () => job.run(async p => {
    const doc = pdf.doc!
    const idx = pages.trim() ? parseRanges(pages, doc.numPages).flat() : Array.from({ length: doc.numPages }, (_, i) => i)
    const out: OutFile[] = []
    const name = baseName(pdf.file!.name)
    for (let k = 0; k < idx.length; k++) {
      p(k / idx.length, `Page ${idx[k] + 1}…`); await tick()
      const c = await renderPage(await doc.getPage(idx[k] + 1), dpi / 72)
      const blob = await canvasToBlob(c, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.92)
      out.push({ name: `${name}-page-${idx[k] + 1}.${fmt}`, blob })
      c.width = c.height = 0
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear() }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => pdf.load(f[0])} /><ErrorNote error={pdf.error} /></div>
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{pdf.file?.name}</span><span className="size">{pdf.doc.numPages} pages</span><button className="btn btn-sm btn-outline" onClick={pdf.clear}>Change</button></div>
        <div className="grid-2">
          <div className="field">Format<div className="seg">{(['jpg', 'png'] as const).map(f => <button key={f} className={fmt === f ? 'on' : ''} onClick={() => setFmt(f)}>{f.toUpperCase()}</button>)}</div></div>
          <div className="field">Quality<div className="seg">{[[96, 'Screen'], [150, 'Standard'], [300, 'Print']].map(([d, l]) => <button key={d} className={dpi === d ? 'on' : ''} onClick={() => setDpi(d as number)}>{l}</button>)}</div></div>
        </div>
        <label className="field">Pages <span className="hint">Leave empty for all pages, or type e.g. 1-3, 5</span><input className="input" value={pages} onChange={e => setPages(e.target.value)} placeholder="All pages" /></label>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to {fmt.toUpperCase()}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

import { useState } from 'react'
import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import { RotateCw, RotateCcw } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { PageThumb } from '../../components/PdfThumbs'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { baseName, pdfBlob } from '../../lib/files'

export default function RotatePdf() {
  const pdf = usePdf()
  const job = useJob()
  const [rot, setRot] = useState<number[]>([])
  const n = pdf.doc?.numPages ?? 0
  const all = (d: number) => setRot(Array.from({ length: n }, (_, i) => ((rot[i] ?? 0) + d + 360) % 360))
  const one = (i: number, d: number) => setRot(r => { const x = Array.from({ length: n }, (_, k) => r[k] ?? 0); x[i] = (x[i] + d + 360) % 360; return x })

  const save = () => job.run(async p => {
    p(0.1, 'Reading the PDF…'); await tick()
    const doc = await PDFDocument.load(pdf.bytes!)
    p(0.4, 'Turning the pages…'); await tick()
    doc.getPages().forEach((pg, i) => { if (rot[i]) pg.setRotation(degrees((pg.getRotation().angle + rot[i]) % 360)) })
    p(0.6, 'Saving the new PDF…'); await tick()
    return [{ name: `${baseName(pdf.file!.name)}-rotated.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear(); setRot([]) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => { setRot([]); pdf.load(f[0]) }} /><ErrorNote error={pdf.error} /></div>
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row">
          <button className="btn btn-outline" onClick={() => all(-90)}><RotateCcw size={18} /> Rotate all left</button>
          <button className="btn btn-outline" onClick={() => all(90)}><RotateCw size={18} /> Rotate all right</button>
          <button className="btn btn-outline" onClick={() => setRot([])}>Reset</button>
          <button className="btn btn-primary btn-lg" disabled={job.busy || !rot.some(Boolean)} onClick={save}>Save PDF</button>
        </div>
        <div className="status">Or rotate single pages with the buttons under each page.</div>
        <ErrorNote error={job.error} />
      </div>
      {job.busy && <Progress />}
      <div className="panel">
        <div className="thumbs">
          {Array.from({ length: n }, (_, i) => (
            <div className="thumb" key={i}>
              <PageThumb doc={pdf.doc!} index={i} rotate={rot[i] ?? 0} />
              <div>Page {i + 1}</div>
              <div className="tools-row">
                <button className="mini" aria-label="Rotate left" onClick={() => one(i, -90)}><RotateCcw size={14} /></button>
                <button className="mini" aria-label="Rotate right" onClick={() => one(i, 90)}><RotateCw size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

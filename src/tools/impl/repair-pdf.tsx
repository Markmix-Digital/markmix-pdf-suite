import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { runQpdf, useWarmQpdf } from '../../lib/qpdf'
import { openPdf, renderPage } from '../../lib/pdf'

async function repair(bytes: Uint8Array): Promise<{ bytes: Uint8Array; how: string }> {
  // 1. qpdf rebuilds the file structure and cross-reference table.
  try { return { bytes: await runQpdf(['--object-streams=preserve', '/in.pdf', '/out.pdf'], { '/in.pdf': bytes }), how: 'rebuilt' } } catch { /* try next */ }
  // 2. Copy every readable page into a fresh document.
  try {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false } as any)
    const out = await PDFDocument.create()
    ;(await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p))
    return { bytes: await out.save(), how: 'copied' }
  } catch { /* try next */ }
  // 3. Last resort: render what can be seen into a new PDF.
  const doc = await openPdf(bytes)
  const out = await PDFDocument.create()
  for (let i = 1; i <= doc.numPages; i++) {
    try {
      const page = await doc.getPage(i)
      const v = page.getViewport({ scale: 1 })
      const c = await renderPage(page, 2)
      const img = await out.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()))
      out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
    } catch { /* skip unreadable page */ }
  }
  if (!out.getPageCount()) throw new Error('This file is too damaged to recover.')
  return { bytes: await out.save(), how: 'rendered' }
}

export default function RepairPdf() {
  useWarmQpdf()
  const [files, setFiles] = useState<File[]>([])
  const job = useJob()
  const go = () => job.run(async p => {
    const out: OutFile[] = []
    let rendered = false
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Repairing ${files[i].name}…`)
      try {
        const r = await repair(await readBytes(files[i]))
        if (r.how === 'rendered') rendered = true
        out.push({ name: `${baseName(files[i].name)}-repaired.pdf`, blob: pdfBlob(r.bytes) })
      } catch (e: any) { throw new Error(`${files[i].name}: ${e.message}`) }
    }
    if (rendered) job.setNote('Some files were badly damaged, so we rebuilt them from what could be seen. Their text may not be selectable — use OCR PDF to fix that.')
    return out
  })
  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Repair</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

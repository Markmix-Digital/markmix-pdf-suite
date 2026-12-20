import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, readBytes, type OutFile } from '../../lib/files'
import { openPdf, pageLines, renderPage, type TextLine } from '../../lib/pdf'
import { linesToBlocks } from '../../lib/pdfStructure'
import { blocksToDocx, imagesToDocx } from '../../lib/docxOut'

export default function PdfToWord() {
  const [files, setFiles] = useState<File[]>([])
  const [mode, setMode] = useState<'edit' | 'exact'>('edit')
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    let scanned = false
    for (let f = 0; f < files.length; f++) {
      const doc = await openPdf(await readBytes(files[f]))
      const step = (i: number) => p((f + i / doc.numPages) / files.length, `${files[f].name}: page ${i} of ${doc.numPages}`)
      let blob: Blob
      if (mode === 'edit') {
        const pages: TextLine[][] = []
        for (let i = 1; i <= doc.numPages; i++) { step(i); pages.push(await pageLines(await doc.getPage(i))) }
        const blocks = linesToBlocks(pages)
        if (!blocks.some(b => b.type !== 'page')) scanned = true
        blob = await blocksToDocx(blocks)
      } else {
        const imgs = []
        for (let i = 1; i <= doc.numPages; i++) {
          step(i)
          const page = await doc.getPage(i)
          const v = page.getViewport({ scale: 1 })
          const c = await renderPage(page, 150 / 72)
          imgs.push({ jpg: new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.85)).arrayBuffer()), wPt: v.width, hPt: v.height })
        }
        blob = await imagesToDocx(imgs)
      }
      doc.loadingTask.destroy()
      out.push({ name: `${baseName(files[f].name)}.docx`, blob })
    }
    if (scanned) job.setNote('No text was found in some pages — they look like scans. Run OCR PDF first, then convert again.')
    return out
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="grid-2">
          {([['edit', 'Editable text', 'Headings, paragraphs and lists you can edit. Best for letters, reports and CVs.'], ['exact', 'Exact look', 'Each page becomes a picture in Word. Looks identical, but the text is not editable.']] as const).map(([v, l, h]) => (
            <label key={v} className="file-item" style={{ cursor: 'pointer', outline: mode === v ? '2px solid var(--brand)' : undefined }}>
              <input type="radio" checked={mode === v} onChange={() => setMode(v)} style={{ accentColor: 'var(--brand)' }} />
              <span><strong>{l}</strong><br /><span className="status">{h}</span></span>
            </label>
          ))}
        </div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to Word</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

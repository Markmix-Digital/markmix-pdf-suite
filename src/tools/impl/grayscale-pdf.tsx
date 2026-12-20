import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, canvasToBlob, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { openPdf, renderPage } from '../../lib/pdf'

export default function GrayscalePdf() {
  const [files, setFiles] = useState<File[]>([])
  const [dpi, setDpi] = useState(150)
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    for (let f = 0; f < files.length; f++) {
      const src = await openPdf(await readBytes(files[f]))
      const doc = await PDFDocument.create()
      for (let i = 1; i <= src.numPages; i++) {
        p((f + i / src.numPages) / files.length, `${files[f].name}: page ${i} of ${src.numPages}`)
        await tick()
        const page = await src.getPage(i)
        const v = page.getViewport({ scale: 1 })
        const c = await renderPage(page, dpi / 72, { grayscale: true })
        const img = await doc.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.85)).arrayBuffer()))
        doc.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
      }
      src.loadingTask.destroy()
      out.push({ name: `${baseName(files[f].name)}-grayscale.pdf`, blob: pdfBlob(await doc.save()) })
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="field">Print quality
          <div className="seg">{[[100, 'Draft'], [150, 'Standard'], [220, 'High']].map(([d, l]) => <button key={d} className={dpi === d ? 'on' : ''} onClick={() => setDpi(d as number)}>{l}</button>)}</div>
        </div>
        <div className="note">Pages are converted to black-and-white images, so text can't be selected afterwards. That's perfect for printing.</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to grayscale</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

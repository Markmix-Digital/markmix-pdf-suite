import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Copy, Download } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, downloadBlob, isPdf, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { openPdf, renderPage } from '../../lib/pdf'
import { addTextLayer, getOcr, OCR_LANGS, recognize } from '../../lib/ocr'

export default function OcrPdf() {
  const [files, setFiles] = useState<File[]>([])
  const [lang, setLang] = useState('eng')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const job = useJob()

  const go = () => job.run(async p => {
    p(0.02, 'Loading text recognition…')
    const worker = await getOcr([lang])
    const out: OutFile[] = []
    const allText: string[] = []
    try {
      for (let f = 0; f < files.length; f++) {
        const file = files[f]
        const fontCache = {}
        if (isPdf(file)) {
          const bytes = await readBytes(file)
          const view = await openPdf(bytes)
          const doc = await PDFDocument.load(bytes)
          for (let i = 1; i <= view.numPages; i++) {
            p(0.1 + 0.9 * ((f + (i - 1) / view.numPages) / files.length), `${file.name}: reading page ${i} of ${view.numPages}…`)
            const page = await view.getPage(i)
            const c = await renderPage(page, 220 / 72)
            const r = await recognize(worker, c)
            allText.push(r.text)
            await addTextLayer(doc, doc.getPage(i - 1), r, fontCache)
          }
          view.loadingTask.destroy()
          out.push({ name: `${baseName(file.name)}-searchable.pdf`, blob: pdfBlob(await doc.save()) })
        } else {
          p(0.1 + 0.9 * (f / files.length), `Reading ${file.name}…`)
          const bmp = await decodeImage(file)
          const c = bitmapToCanvas(bmp, 3000, '#fff'); bmp.close()
          const r = await recognize(worker, c)
          allText.push(r.text)
          const doc = await PDFDocument.create()
          const jpg = await doc.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.88)).arrayBuffer()))
          const W = c.width * 0.36, H = c.height * 0.36
          const page = doc.addPage([W, H]); page.drawImage(jpg, { x: 0, y: 0, width: W, height: H })
          await addTextLayer(doc, page, r, fontCache)
          out.push({ name: `${baseName(file.name)}-searchable.pdf`, blob: pdfBlob(await doc.save()) })
        }
      }
    } finally { /* the worker stays loaded for the next file */ }
    const t = allText.join('\n\n').trim()
    if (!t) throw new Error('No text could be found. Make sure the scan is clear, upright and in the language you picked.')
    setText(t)
    out.push({ name: files.length === 1 ? `${baseName(files[0].name)}.txt` : 'ocr-text.txt', blob: new Blob([t], { type: 'text/plain' }) })
    return out
  })

  if (job.results.length) return (
    <div className="stack">
      <Result files={job.results} onReset={() => { job.reset(); setFiles([]); setText('') }} />
      {text && <div className="panel stack">
        <div className="row">
          <strong>Recognised text</strong>
          <button className="btn btn-sm btn-outline" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}><Copy size={15} /> {copied ? 'Copied!' : 'Copy text'}</button>
          <button className="btn btn-sm btn-outline" onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), 'ocr-text.txt')}><Download size={15} /> .txt</button>
        </div>
        <textarea className="text-out" value={text} onChange={e => setText(e.target.value)} />
      </div>}
    </div>
  )
  if (!files.length) return <FileDrop accept={`application/pdf,.pdf,${IMAGE_ACCEPT}`} multiple camera onFiles={f => { setFiles(f); getOcr([lang]).catch(() => {}) }} hint="Scanned PDFs, photos of documents or screenshots." />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <label className="field">Language of the text
          <select className="select" value={lang} onChange={e => { setLang(e.target.value); getOcr([e.target.value]).catch(() => {}) }}>{OCR_LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {lang !== 'eng' && <span className="hint">This language downloads once (about 2–10 MB).</span>}
        </label>
        <div className="note">You'll get a searchable PDF (looks the same, but text can be found and copied) and a plain text file.</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Recognise text</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

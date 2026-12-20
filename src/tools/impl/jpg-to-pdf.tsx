import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, pdfBlob, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, imageToJpegBytes } from '../../lib/image'
import { mm, PAPER } from '../../lib/pdfdraw'

type Size = 'fit' | 'A4' | 'Letter'
type Orient = 'auto' | 'portrait' | 'landscape'

export default function JpgToPdf() {
  const [files, setFiles] = useState<File[]>([])
  const [size, setSize] = useState<Size>('A4')
  const [orient, setOrient] = useState<Orient>('auto')
  const [margin, setMargin] = useState(0)
  const [separate, setSeparate] = useState(false)
  const job = useJob()

  const go = () => job.run(async p => {
    const docs: PDFDocument[] = []
    let doc = await PDFDocument.create()
    docs.push(doc)
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Adding ${files[i].name}…`); await tick()
      if (separate && i > 0) { doc = await PDFDocument.create(); docs.push(doc) }
      const img = await imageToJpegBytes(files[i], 3500)
      const jpg = await doc.embedJpg(img.bytes)
      let W: number, H: number
      if (size === 'fit') { W = img.width * 0.75; H = img.height * 0.75 } // 96 dpi
      else {
        const [a, b] = PAPER[size]
        const land = orient === 'landscape' || (orient === 'auto' && img.width > img.height)
        W = land ? b : a; H = land ? a : b
      }
      const m = size === 'fit' ? 0 : mm(margin)
      const s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height)
      const w = img.width * s, h = img.height * s
      doc.addPage([W, H]).drawImage(jpg, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h })
    }
    const out: OutFile[] = []
    for (let i = 0; i < docs.length; i++) {
      const name = separate ? `${baseName(files[i].name)}.pdf` : files.length === 1 ? `${baseName(files[0].name)}.pdf` : 'images.pdf'
      out.push({ name, blob: pdfBlob(await docs[i].save()) })
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept={IMAGE_ACCEPT} multiple camera onFiles={setFiles} hint="JPG, PNG, WebP, HEIC and more. Or take photos with your camera." />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} reorder />
        <FileDrop accept={IMAGE_ACCEPT} multiple camera label="Add more images" hint="Drop, choose or take more photos" onFiles={f => setFiles(x => [...x, ...f])} />
        <div className="grid-2">
          <div className="field">Page size
            <div className="seg">{([['A4', 'A4'], ['Letter', 'Letter'], ['fit', 'Same as image']] as [Size, string][]).map(([v, l]) => <button key={v} className={size === v ? 'on' : ''} onClick={() => setSize(v)}>{l}</button>)}</div>
          </div>
          {size !== 'fit' && <div className="field">Orientation
            <div className="seg">{([['auto', 'Auto'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] as [Orient, string][]).map(([v, l]) => <button key={v} className={orient === v ? 'on' : ''} onClick={() => setOrient(v)}>{l}</button>)}</div>
          </div>}
          {size !== 'fit' && <div className="field">Margin
            <div className="seg">{[[0, 'None'], [10, 'Small'], [20, 'Big']].map(([v, l]) => <button key={v} className={margin === v ? 'on' : ''} onClick={() => setMargin(v as number)}>{l}</button>)}</div>
          </div>}
        </div>
        {files.length > 1 && <label className="check"><input type="checkbox" checked={separate} onChange={e => setSeparate(e.target.checked)} /> Make a separate PDF for each image</label>}
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to PDF</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

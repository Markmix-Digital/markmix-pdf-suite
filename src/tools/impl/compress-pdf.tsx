import { useState } from 'react'
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, canvasToBlob, formatBytes, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { runQpdf } from '../../lib/qpdf'
import { openPdf, renderPage } from '../../lib/pdf'

type Level = 'light' | 'recommended' | 'strong' | 'max'
const LEVELS: Record<Level, { label: string; hint: string; q: number; maxPx: number }> = {
  light: { label: 'Light', hint: 'Best quality, smaller size', q: 0, maxPx: 0 },
  recommended: { label: 'Recommended', hint: 'Good quality, much smaller', q: 0.72, maxPx: 2000 },
  strong: { label: 'Strong', hint: 'Lower image quality, smallest with text kept', q: 0.5, maxPx: 1300 },
  max: { label: 'Maximum', hint: 'Pages become images. Text can no longer be selected.', q: 0.55, maxPx: 0 }
}

/** Re-encode the JPEG photos inside a PDF at a lower quality/size. Text and vectors are untouched. */
async function recompressImages(doc: PDFDocument, q: number, maxPx: number) {
  const ctx = doc.context
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const d = obj.dict
    if (d.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue
    let filter = d.get(PDFName.of('Filter'))
    if (filter instanceof PDFArray && filter.size() === 1) filter = filter.get(0)
    if (filter !== PDFName.of('DCTDecode')) continue
    const cs = d.get(PDFName.of('ColorSpace'))
    if (cs !== PDFName.of('DeviceRGB') && cs !== PDFName.of('DeviceGray')) continue // leave CMYK/ICC images alone
    if (d.get(PDFName.of('Decode')) || d.get(PDFName.of('ImageMask'))) continue
    try {
      const bmp = await createImageBitmap(new Blob([obj.contents as BlobPart], { type: 'image/jpeg' }))
      const s = maxPx ? Math.min(1, maxPx / Math.max(bmp.width, bmp.height)) : 1
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s))
      const g = c.getContext('2d')!
      g.drawImage(bmp, 0, 0, c.width, c.height)
      bmp.close()
      const gray = cs === PDFName.of('DeviceGray')
      if (gray) {
        const im = g.getImageData(0, 0, c.width, c.height)
        for (let i = 0; i < im.data.length; i += 4) { const y = im.data[i]; im.data[i + 1] = y; im.data[i + 2] = y }
        g.putImageData(im, 0, 0)
      }
      const jpg = new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', q)).arrayBuffer())
      if (jpg.length >= obj.contents.length) continue
      const dict: Record<string, any> = {
        Type: 'XObject', Subtype: 'Image', Width: c.width, Height: c.height,
        ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode'
      }
      const ns = ctx.stream(jpg, dict)
      const smask = d.get(PDFName.of('SMask'))
      if (smask) ns.dict.set(PDFName.of('SMask'), smask)
      ns.dict.set(PDFName.of('Length'), PDFNumber.of(jpg.length))
      ctx.assign(ref, ns)
    } catch { /* skip images the browser can't decode */ }
    await tick()
  }
}

async function compressOne(file: File, level: Level, p: (v: number) => void): Promise<Uint8Array> {
  const original = await readBytes(file)
  let bytes = original
  const cfg = LEVELS[level]
  if (level === 'max') {
    const src = await openPdf(original)
    const out = await PDFDocument.create()
    for (let i = 1; i <= src.numPages; i++) {
      p(i / src.numPages)
      const page = await src.getPage(i)
      const v = page.getViewport({ scale: 1 })
      const canvas = await renderPage(page, 110 / 72)
      const img = await out.embedJpg(new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', cfg.q)).arrayBuffer()))
      out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
    }
    src.loadingTask.destroy()
    bytes = await out.save()
  } else if (level !== 'light') {
    const doc = await PDFDocument.load(original)
    await recompressImages(doc, cfg.q, cfg.maxPx)
    bytes = await doc.save({ useObjectStreams: true })
  }
  p(0.95)
  try {
    bytes = await runQpdf(['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', '/in.pdf', '/out.pdf'], { '/in.pdf': bytes })
  } catch { /* keep what we have */ }
  return bytes.length < original.length ? bytes : original
}

export default function CompressPdf() {
  const [files, setFiles] = useState<File[]>([])
  const [level, setLevel] = useState<Level>('recommended')
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    let before = 0, after = 0
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Compressing ${files[i].name}…`)
      const b = await compressOne(files[i], level, v => p((i + v) / files.length))
      before += files[i].size; after += b.length
      out.push({ name: `${baseName(files[i].name)}-compressed.pdf`, blob: pdfBlob(b) })
    }
    const saved = before - after
    job.setNote(saved > 0
      ? `Reduced from ${formatBytes(before)} to ${formatBytes(after)} — ${Math.round((saved / before) * 100)}% smaller.`
      : `This file is already well compressed. Try “Strong” or “Maximum” for a smaller file.`)
    return out
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="grid-2">
          {(Object.keys(LEVELS) as Level[]).map(l => (
            <label key={l} className={`file-item`} style={{ cursor: 'pointer', outline: level === l ? '2px solid var(--brand)' : undefined }}>
              <input type="radio" name="lvl" checked={level === l} onChange={() => setLevel(l)} style={{ accentColor: 'var(--brand)' }} />
              <span><strong>{LEVELS[l].label}</strong><br /><span className="status">{LEVELS[l].hint}</span></span>
            </label>
          ))}
        </div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Compress {files.length > 1 ? `${files.length} PDFs` : 'PDF'}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

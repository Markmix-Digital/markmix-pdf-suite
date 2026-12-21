import { useState } from 'react'
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, formatBytes, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { runQpdf, useWarmQpdf } from '../../lib/qpdf'
import { openPdf, renderPage } from '../../lib/pdf'

type Level = 'light' | 'recommended' | 'strong' | 'max'
const LEVELS: Record<Level, { label: string; hint: string; q: number; maxPx: number }> = {
  light: { label: 'Light', hint: 'Best quality, smaller size', q: 0, maxPx: 0 },
  recommended: { label: 'Recommended', hint: 'Good quality, much smaller', q: 0.72, maxPx: 2000 },
  strong: { label: 'Strong', hint: 'Lower image quality, smallest with text kept', q: 0.5, maxPx: 1300 },
  max: { label: 'Maximum', hint: 'Pages become images. Text can no longer be selected.', q: 0.55, maxPx: 0 }
}

/** Shrink one JPEG. Runs off the main page where the browser allows (OffscreenCanvas). */
async function shrinkJpeg(src: Uint8Array, q: number, maxPx: number): Promise<{ jpg: Uint8Array; w: number; h: number } | null> {
  const bmp = await createImageBitmap(new Blob([src as BlobPart], { type: 'image/jpeg' }))
  const s = maxPx ? Math.min(1, maxPx / Math.max(bmp.width, bmp.height)) : 1
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s))
  let blob: Blob
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h)
    const g = c.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(bmp, 0, 0, w, h)
    blob = await c.convertToBlob({ type: 'image/jpeg', quality: q })
  } else {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(bmp, 0, 0, w, h)
    blob = await canvasToBlob(c, 'image/jpeg', q)
  }
  bmp.close()
  const jpg = new Uint8Array(await blob.arrayBuffer())
  return jpg.length < src.length ? { jpg, w, h } : null
}

/** Re-encode the JPEG photos inside a PDF at a lower quality/size. Text and vectors are untouched. */
async function recompressImages(doc: PDFDocument, q: number, maxPx: number, p: (v: number) => void) {
  const ctx = doc.context
  const jobs: { ref: any; obj: PDFRawStream }[] = []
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
    if (obj.contents.length < 12_000) continue // tiny images: not worth it
    jobs.push({ ref, obj })
  }
  // Several photos at once: the browser decodes and encodes them in parallel.
  let next = 0, done = 0
  const lanes = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 1))
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (next < jobs.length) {
      const { ref, obj } = jobs[next++]
      try {
        const r = await shrinkJpeg(obj.contents, q, maxPx)
        if (r) {
          const ns = ctx.stream(r.jpg, { Type: 'XObject', Subtype: 'Image', Width: r.w, Height: r.h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' })
          const smask = obj.dict.get(PDFName.of('SMask'))
          if (smask) ns.dict.set(PDFName.of('SMask'), smask)
          ns.dict.set(PDFName.of('Length'), PDFNumber.of(r.jpg.length))
          ctx.assign(ref, ns)
        }
      } catch { /* skip images the browser can't decode */ }
      p(++done / Math.max(1, jobs.length))
    }
  }))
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
    await recompressImages(doc, cfg.q, cfg.maxPx, v => p(0.1 + v * 0.8))
    bytes = await doc.save({ useObjectStreams: true })
  }
  p(0.95)
  try {
    bytes = await runQpdf(['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', '/in.pdf', '/out.pdf'], { '/in.pdf': bytes })
  } catch { /* keep what we have */ }
  return bytes.length < original.length ? bytes : original
}

export default function CompressPdf() {
  useWarmQpdf()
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

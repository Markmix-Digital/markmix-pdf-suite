// PDF compression shared by Compress PDF and Compress Files.
//  • Web: photos inside the PDF are re-encoded with MozJPEG (visually the same, much smaller),
//    then qpdf repacks the whole file. Text and drawings are never touched.
//  • Apps: Ghostscript also rebuilds the PDF; the smaller of the two results is kept.
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray } from '@cantoo/pdf-lib'
import { runQpdf } from './qpdf'
import { openPdf, renderPage } from './pdf'
import { canvasToBlob } from './files'
import { shrinkImage } from './codec'
import { HQ } from './platform'

export type PdfLevel = 'light' | 'recommended' | 'strong' | 'max'
export const PDF_LEVELS: Record<PdfLevel, { label: string; hint: string; q: number; maxPx: number; gs?: string[] }> = {
  light: { label: 'Light', hint: 'Same quality, smaller file (lossless)', q: 0, maxPx: 0 },
  recommended: { label: 'Recommended', hint: 'Looks the same, much smaller', q: 0.8, maxPx: 2400, gs: ['-dPDFSETTINGS=/printer', '-dColorImageResolution=220', '-dGrayImageResolution=220'] },
  strong: { label: 'Strong', hint: 'Smaller still; photos slightly softer, text stays sharp', q: 0.65, maxPx: 1500, gs: ['-dPDFSETTINGS=/ebook'] },
  max: { label: 'Maximum', hint: 'Smallest. Pages become images (text can no longer be selected)', q: 0.6, maxPx: 0 }
}

/** Re-encode the photos inside a PDF. Text and vectors are untouched. */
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
    if (obj.contents.length < 12_000) continue
    jobs.push({ ref, obj })
  }
  let next = 0, done = 0
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < jobs.length) {
      const { ref, obj } = jobs[next++]
      try {
        const r = await shrinkImage(obj.contents, 'image/jpeg', { quality: q, maxPx, format: 'jpeg' })
        if (r) {
          const jpg = new Uint8Array(r.bytes)
          const ns = ctx.stream(jpg, { Type: 'XObject', Subtype: 'Image', Width: r.width, Height: r.height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' })
          const smask = obj.dict.get(PDFName.of('SMask'))
          if (smask) ns.dict.set(PDFName.of('SMask'), smask)
          ns.dict.set(PDFName.of('Length'), PDFNumber.of(jpg.length))
          ctx.assign(ref, ns)
        }
      } catch { /* skip images that can't be decoded */ }
      p(++done / Math.max(1, jobs.length))
    }
  }))
}

let gsWorker: Worker | null = null
let gsSeq = 0
export function ghostscript(bytes: Uint8Array, args: string[]): Promise<Uint8Array> {
  gsWorker ??= new Worker(new URL('../workers/gs.worker.ts', import.meta.url), { type: 'module' })
  const id = ++gsSeq
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<{ id: number; out?: Uint8Array; error?: string }>) => {
      if (e.data.id !== id) return
      gsWorker!.removeEventListener('message', onMsg)
      e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.out!)
    }
    gsWorker!.addEventListener('message', onMsg)
    const copy = bytes.slice()
    gsWorker!.postMessage({ id, bytes: copy, args }, [copy.buffer])
  })
}

const repack = (b: Uint8Array) => runQpdf(['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', '/in.pdf', '/out.pdf'], { '/in.pdf': b })

/** Compress one PDF. Never returns a file bigger than the original. */
export async function compressPdf(original: Uint8Array, level: PdfLevel, p: (v: number, label?: string) => void = () => {}): Promise<Uint8Array> {
  const cfg = PDF_LEVELS[level]
  let best = original
  const keep = (b: Uint8Array | null | undefined) => { if (b && b.length < best.length) best = b }

  if (level === 'max') {
    const src = await openPdf(original)
    const out = await PDFDocument.create()
    for (let i = 1; i <= src.numPages; i++) {
      p((i / src.numPages) * 0.9, `Page ${i} of ${src.numPages}…`)
      const page = await src.getPage(i)
      const v = page.getViewport({ scale: 1 })
      const canvas = await renderPage(page, 120 / 72)
      const raw = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.95)).arrayBuffer())
      const small = await shrinkImage(raw, 'image/jpeg', { quality: cfg.q, format: 'jpeg' }).catch(() => null)
      const img = await out.embedJpg(small ? new Uint8Array(small.bytes) : raw)
      out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
    }
    src.loadingTask.destroy()
    keep(await out.save())
  } else if (level !== 'light') {
    p(0.05, 'Compressing photos…')
    const doc = await PDFDocument.load(original, { ignoreEncryption: false })
    await recompressImages(doc, cfg.q, cfg.maxPx, v => p(0.05 + v * 0.55, 'Compressing photos…'))
    keep(await doc.save({ useObjectStreams: true }))
    if (HQ && cfg.gs) {
      p(0.65, 'Rebuilding with Ghostscript…')
      try {
        const g = await ghostscript(original, ['-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.6', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-dQUIET', '-dDetectDuplicateImages=true', '-dCompressFonts=true', '-dSubsetFonts=true', ...cfg.gs])
        console.info(`[engine] ghostscript ok (${g.length} bytes)`)
        keep(g)
      } catch (e) { console.warn('[engine] ghostscript failed', e) }
    }
  }
  p(0.92, 'Packing…')
  try { keep(await repack(best)) } catch { /* keep what we have */ }
  return best
}

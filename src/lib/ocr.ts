import { StandardFonts, degrees, pushGraphicsState, popGraphicsState, setTextRenderingMode, setCharacterSqueeze, TextRenderingMode, type PDFDocument, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { displaySize, toMedia } from './pdfdraw'

import { HQ, HQ_AI, oneTime } from './platform'

export const OCR_LANGS: [string, string][] = [
  ['eng', 'English'], ['fra', 'French'], ['spa', 'Spanish'], ['por', 'Portuguese'], ['deu', 'German'],
  ['ita', 'Italian'], ['nld', 'Dutch'], ['ara', 'Arabic'], ['hin', 'Hindi'], ['chi_sim', 'Chinese (Simplified)'], ['swa', 'Swahili'], ['yor', 'Yoruba']
]

export type OcrWord = { text: string; x0: number; y0: number; x1: number; y1: number }
export type OcrResult = { text: string; words: OcrWord[]; width: number; height: number }

type Worker = { recognize: (img: any, opts?: any, out?: any) => Promise<{ data: any }>; terminate: () => Promise<any> }

const warm = new Map<string, Promise<Worker>>()

/**
 * Get an OCR worker for these languages, reusing one that is already loaded. Call it as soon as the
 * visitor picks a file, so the engine loads while they choose their options.
 */
export function getOcr(langs: string[], onProgress?: (v: number, label: string) => void): Promise<Worker> {
  const key = langs.join('+')
  let w = warm.get(key)
  if (!w) {
    w = createOcr(langs, onProgress).catch(e => { warm.delete(key); throw e })
    warm.set(key, w)
  }
  return w
}

/** Start an OCR worker. Everything it needs comes from our own site. */
export async function createOcr(langs: string[], onProgress?: (v: number, label: string) => void): Promise<Worker> {
  const { createWorker } = await import('tesseract.js')
  return createWorker(langs, 1, {
    workerPath: '/engines/ocr/worker.min.js',
    corePath: '/engines/ocr/core',
    // Every language is served from our own site. The apps use the most accurate English model.
    langPath: HQ_AI && langs.length === 1 && langs[0] === 'eng' ? '/engines/ocr/lang-best' : '/engines/ocr/lang',
    ...(HQ ? { cacheMethod: 'none' } : {}),
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (!onProgress) return
      if (m.status.includes('loading')) onProgress(m.progress * 0.1, `Loading text recognition${oneTime('6 MB')}…`)
    }
  } as any) as unknown as Worker
}

export async function recognize(worker: Worker, image: HTMLCanvasElement): Promise<OcrResult> {
  const { data } = await worker.recognize(image, {}, { text: true, blocks: true })
  const words: OcrWord[] = []
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
    if (w.text.trim() && w.confidence > 20) words.push({ text: w.text, ...w.bbox })
  }
  return { text: (data.text ?? '').trim(), words, width: image.width, height: image.height }
}

/**
 * Lay invisible, selectable text over a page at the positions where words were found,
 * so the page looks the same but can be searched and copied.
 */
export async function addTextLayer(doc: PDFDocument, page: PDFPage, ocr: OcrResult, fontCache: { font?: PDFFont }) {
  const font = (fontCache.font ??= await doc.embedFont(StandardFonts.Helvetica))
  const { width: W, height: H } = displaySize(page)
  const sx = W / ocr.width, sy = H / ocr.height
  for (const w of ocr.words) {
    const text = [...w.text].map(ch => { try { font.encodeText(ch); return ch } catch { return '?' } }).join('')
    const hPt = (w.y1 - w.y0) * sy
    const size = Math.max(2, hPt * 0.9)
    const natural = font.widthOfTextAtSize(text, size)
    if (!natural) continue
    const squeeze = Math.max(10, Math.min(400, (((w.x1 - w.x0) * sx) / natural) * 100))
    const p = toMedia(page, w.x0 * sx, H - w.y1 * sy + hPt * 0.18)
    page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible), setCharacterSqueeze(squeeze))
    page.drawText(text, { x: p.x, y: p.y, size, font, rotate: degrees(p.rotate) })
    page.pushOperators(popGraphicsState())
  }
}

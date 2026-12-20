import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null

export function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const lib = await import('pdfjs-dist')
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    })()
  }
  return pdfjsPromise
}

export class PasswordError extends Error {}

export async function openPdf(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const lib = await pdfjs()
  try {
    // pdf.js takes ownership of the buffer, so give it a copy.
    return await lib.getDocument({ data: bytes.slice(), password }).promise
  } catch (e: any) {
    if (e?.name === 'PasswordException') throw new PasswordError(password ? 'Wrong password' : 'This PDF is password protected')
    throw new Error('Could not read this PDF. It may be damaged — try Repair PDF.')
  }
}

export async function renderPage(page: PDFPageProxy, scale: number, opts: { grayscale?: boolean } = {}): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvasContext: ctx, viewport, canvas } as any).promise
  if (opts.grayscale) {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      d[i] = d[i + 1] = d[i + 2] = y
    }
    ctx.putImageData(img, 0, 0)
  }
  return canvas
}

/** Render to fit a target width in CSS pixels (used for thumbnails/previews). */
export async function renderPageFit(page: PDFPageProxy, width: number) {
  const v = page.getViewport({ scale: 1 })
  const scale = (width * Math.min(2, window.devicePixelRatio || 1)) / v.width
  return renderPage(page, scale)
}

export type TextLine = { text: string; size: number; y: number; x: number; items: { str: string; x: number; w: number }[] }

/** Group a page's text into lines, top to bottom. */
export async function pageLines(page: PDFPageProxy): Promise<TextLine[]> {
  const content = await page.getTextContent()
  const items = (content.items as any[]).filter(i => typeof i.str === 'string' && i.str.length)
  const lines: TextLine[] = []
  for (const it of items) {
    const [, , , d, x, y] = it.transform as number[]
    const size = Math.abs(d) || it.height || 10
    let line = lines.find(l => Math.abs(l.y - y) < size * 0.5)
    if (!line) { line = { text: '', size, y, x, items: [] }; lines.push(line) }
    line.items.push({ str: it.str, x, w: it.width })
    line.size = Math.max(line.size, size)
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x)
    l.x = l.items[0]?.x ?? 0
    let out = ''
    let end = -Infinity
    for (const it of l.items) {
      if (out && it.x - end > l.size * 0.25 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' '
      out += it.str
      end = it.x + it.w
    }
    l.text = out.replace(/\s+/g, ' ').trim()
  }
  return lines.filter(l => l.text).sort((a, b) => b.y - a.y)
}

export async function pageText(page: PDFPageProxy) {
  return (await pageLines(page)).map(l => l.text).join('\n')
}

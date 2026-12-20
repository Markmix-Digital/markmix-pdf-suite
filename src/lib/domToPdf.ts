import { PDFDocument } from '@cantoo/pdf-lib'
import { canvasToBlob } from './files'
import { addTextLayer, type OcrWord } from './ocr'

/** An off-screen area where documents are laid out before being turned into PDF pages. */
export function stageElement(width = 1400) {
  const el = document.createElement('div')
  el.style.cssText = `position:absolute;left:-100000px;top:0;width:${width}px;background:#fff;color:#000;`
  document.body.appendChild(el)
  return el
}

async function waitForAssets(root: HTMLElement) {
  await (document as any).fonts?.ready
  await Promise.all(Array.from(root.querySelectorAll('img')).map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r })))
}

/** Positions of every word inside `el`, in CSS pixels from its top-left corner. */
export function wordBoxes(el: HTMLElement): OcrWord[] {
  const base = el.getBoundingClientRect()
  const out: OcrWord[] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? ''
    const re = /\S+/g
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length)
      const r = range.getBoundingClientRect()
      if (r.width < 0.5 || r.height < 0.5) continue
      out.push({ text: m[0], x0: r.left - base.left, y0: r.top - base.top, x1: r.right - base.left, y1: r.bottom - base.top })
    }
  }
  return out
}

/**
 * Turn rendered HTML pages into PDF pages: each page is a sharp picture with an invisible text layer,
 * so it looks right and the text can still be searched and copied.
 * Pages taller than `pageHeightPx` are split at the nearest paragraph or table row.
 */
export async function pagesToPdf(pages: HTMLElement[], pageHeightPx: (el: HTMLElement) => number, onProgress: (v: number) => void, scale = 2) {
  const { default: html2canvas } = await import('html2canvas')
  const doc = await PDFDocument.create()
  const fontCache = {}
  for (let i = 0; i < pages.length; i++) {
    onProgress(i / pages.length)
    const el = pages[i]
    await waitForAssets(el)
    const W = el.offsetWidth, Hfull = el.offsetHeight
    const pageH = Math.max(100, pageHeightPx(el))
    const cs = getComputedStyle(el)
    const padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0
    const full = await html2canvas(el, { scale, backgroundColor: '#ffffff', logging: false, useCORS: true })
    const words = wordBoxes(el)
    // Work out where to cut long pages.
    const slices: [number, number][] = []
    if (Hfull <= pageH * 1.02) slices.push([0, Hfull])
    else {
      const top = el.getBoundingClientRect().top
      const cuts = Array.from(el.querySelectorAll('p, li, tr, img, h1, h2, h3, h4, h5, h6, table'))
        .map(c => c.getBoundingClientRect().bottom - top).filter(b => b > 0).sort((a, b) => a - b)
      const usable = pageH - padT - padB
      let start = padT
      const end = Hfull - padB
      while (start < end - 1) {
        const limit = start + usable
        let cut = limit >= end ? end : cuts.filter(c => c > start + usable * 0.5 && c <= limit).pop() ?? limit
        cut = Math.min(cut, end)
        slices.push([start, cut])
        start = cut
      }
    }
    for (const [s, e] of slices) {
      const single = slices.length === 1
      const outH = single ? Hfull : pageH
      const offset = single ? 0 : padT
      const c = document.createElement('canvas')
      c.width = Math.round(W * scale); c.height = Math.round(outH * scale)
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      g.drawImage(full, 0, s * scale, full.width, (e - s) * scale, 0, offset * scale, full.width, (e - s) * scale)
      const jpg = await doc.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()))
      const wPt = W * 0.75, hPt = outH * 0.75
      const page = doc.addPage([wPt, hPt])
      page.drawImage(jpg, { x: 0, y: 0, width: wPt, height: hPt })
      const inSlice = words.filter(w => (w.y0 + w.y1) / 2 >= s && (w.y0 + w.y1) / 2 < e)
        .map(w => ({ ...w, y0: w.y0 - s + offset, y1: w.y1 - s + offset }))
      await addTextLayer(doc, page, { text: '', words: inSlice, width: W, height: outH }, fontCache)
    }
  }
  onProgress(1)
  return doc.save()
}

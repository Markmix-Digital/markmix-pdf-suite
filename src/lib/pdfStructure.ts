import type { TextLine } from './pdf'

export type Block =
  | { type: 'h1' | 'h2' | 'h3' | 'p'; text: string }
  | { type: 'li'; text: string; ordered: boolean }
  | { type: 'page' }

/** Turn positioned text lines into headings, paragraphs and lists. */
export function linesToBlocks(pages: TextLine[][]): Block[] {
  const all = pages.flat()
  if (!all.length) return []
  const counts = new Map<number, number>()
  for (const l of all) { const k = Math.round(l.size); counts.set(k, (counts.get(k) ?? 0) + l.text.length) }
  const body = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const out: Block[] = []
  pages.forEach((lines, pi) => {
    if (pi > 0) out.push({ type: 'page' })
    let para = ''
    let prev: TextLine | null = null
    let lastWasItem = false
    const flush = () => { if (para) { out.push({ type: 'p', text: para.trim() }); para = '' } }
    for (const l of lines) {
      const ratio = l.size / body
      const bullet = l.text.match(/^([•●▪◦‣\-–*]|\d{1,2}[.)])\s+(.*)$/)
      const gap = prev ? prev.y - l.y > prev.size * 1.8 : false
      if (ratio > 1.15 && l.text.length < 120) {
        flush(); lastWasItem = false
        out.push({ type: ratio > 1.7 ? 'h1' : ratio > 1.35 ? 'h2' : 'h3', text: l.text })
      } else if (bullet) {
        flush(); lastWasItem = true
        out.push({ type: 'li', text: bullet[2], ordered: /^\d/.test(bullet[1]) })
      } else if (lastWasItem && !gap && prev && l.x > prev.x + 5) {
        const last = out[out.length - 1]
        if (last.type === 'li') last.text += ' ' + l.text
      } else {
        lastWasItem = false
        if (gap) flush()
        para = para ? (para.endsWith('-') ? para.slice(0, -1) + l.text : `${para} ${l.text}`) : l.text
      }
      prev = l
    }
    flush()
  })
  return out
}

import { useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { openPdf, pageLines, type TextLine } from '../../lib/pdf'
import { baseName, downloadBlob, readBytes } from '../../lib/files'

export function linesToMarkdown(pages: TextLine[][]): string {
  const all = pages.flat()
  if (!all.length) return ''
  // Body size = the most common line height.
  const counts = new Map<number, number>()
  for (const l of all) { const k = Math.round(l.size); counts.set(k, (counts.get(k) ?? 0) + l.text.length) }
  const body = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const out: string[] = []
  for (const lines of pages) {
    let para = ''
    let prev: TextLine | null = null
    const flush = () => { if (para) { out.push(para.trim(), ''); para = '' } }
    for (const l of lines) {
      const ratio = l.size / body
      const bullet = l.text.match(/^([•●▪◦‣\-–*]|\d{1,2}[.)])\s+(.*)$/)
      const gap = prev ? prev.y - l.y > prev.size * 1.8 : false
      if (ratio > 1.15 && l.text.length < 120) {
        flush()
        out.push(`${ratio > 1.7 ? '#' : ratio > 1.35 ? '##' : '###'} ${l.text}`, '')
      } else if (bullet) {
        flush()
        out.push(/^\d/.test(bullet[1]) ? `${bullet[1].replace(')', '.')} ${bullet[2]}` : `- ${bullet[2]}`)
      } else {
        if (gap) flush()
        if (prev && out.length && /^(-|\d+\.) /.test(out[out.length - 1]) && !gap && !para && l.x > prev.x + 5) {
          out[out.length - 1] += ' ' + l.text // wrapped bullet line
        } else {
          if (!para && out.length && /^(-|\d+\.) /.test(out[out.length - 1])) out.push('')
          para = para ? (para.endsWith('-') ? para.slice(0, -1) + l.text : `${para} ${l.text}`) : l.text
        }
      }
      prev = l
    }
    flush()
    out.push('---', '')
  }
  while (out.length && (out[out.length - 1] === '' || out[out.length - 1] === '---')) out.pop()
  return out.join('\n').replace(/\n{3,}/g, '\n\n')
}

export default function PdfToMarkdown() {
  const [md, setMd] = useState('')
  const [name, setName] = useState('')
  const [copied, setCopied] = useState(false)
  const job = useJob()

  const go = (f: File) => job.run(async p => {
    setName(baseName(f.name))
    const doc = await openPdf(await readBytes(f))
    const pages: TextLine[][] = []
    for (let i = 1; i <= doc.numPages; i++) { p(i / doc.numPages, `Reading page ${i}…`); pages.push(await pageLines(await doc.getPage(i))) }
    doc.loadingTask.destroy()
    const text = linesToMarkdown(pages)
    if (!text.trim()) throw new Error('No text found in this PDF. If it is a scan, use OCR PDF first.')
    setMd(text)
  })

  if (md) return (
    <div className="panel stack">
      <div className="row">
        <button className="btn btn-primary" onClick={() => downloadBlob(new Blob([md], { type: 'text/markdown' }), `${name}.md`)}><Download size={18} /> Download .md</button>
        <button className="btn btn-outline" onClick={async () => { await navigator.clipboard.writeText(md); setCopied(true); setTimeout(() => setCopied(false), 1500) }}><Copy size={18} /> {copied ? 'Copied!' : 'Copy'}</button>
        <button className="btn btn-outline" onClick={() => setMd('')}>Convert another</button>
      </div>
      <textarea className="text-out" value={md} onChange={e => setMd(e.target.value)} />
    </div>
  )
  return (
    <div className="stack">
      <FileDrop accept="application/pdf,.pdf" onFiles={f => go(f[0])} />
      <ErrorNote error={job.error} />
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

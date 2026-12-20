import { useState } from 'react'
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, pdfBlob, readBytes } from '../../lib/files'
import { displaySize, hexToRgb01, mm, toMedia } from '../../lib/pdfdraw'
import { rgb } from '@cantoo/pdf-lib'

const POS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const
type Pos = typeof POS[number]
const FORMATS = { n: '1', page: 'Page 1', of: 'Page 1 of 9', slash: '1 / 9' }
type Fmt = keyof typeof FORMATS

export default function PageNumbers() {
  const [file, setFile] = useState<File | null>(null)
  const [pos, setPos] = useState<Pos>('bottom-center')
  const [fmt, setFmt] = useState<Fmt>('n')
  const [start, setStart] = useState(1)
  const [skipFirst, setSkipFirst] = useState(false)
  const [size, setSize] = useState(11)
  const [margin, setMargin] = useState(10)
  const [color, setColor] = useState('#000000')
  const job = useJob()

  const go = () => job.run(async () => {
    const doc = await PDFDocument.load(await readBytes(file!))
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const pages = doc.getPages()
    const counted = skipFirst ? pages.length - 1 : pages.length
    const total = counted + start - 1
    const c = hexToRgb01(color)
    pages.forEach((pg, i) => {
      if (skipFirst && i === 0) return
      const n = start + i - (skipFirst ? 1 : 0)
      const text = fmt === 'n' ? `${n}` : fmt === 'page' ? `Page ${n}` : fmt === 'of' ? `Page ${n} of ${total}` : `${n} / ${total}`
      const { width: W, height: H } = displaySize(pg)
      const tw = font.widthOfTextAtSize(text, size)
      const m = mm(margin)
      const [v, h] = pos.split('-')
      const xd = h === 'left' ? m : h === 'right' ? W - m - tw : (W - tw) / 2
      const yd = v === 'top' ? H - m - size : m
      const p = toMedia(pg, xd, yd)
      pg.drawText(text, { x: p.x, y: p.y, size, font, color: rgb(c.r, c.g, c.b), rotate: degrees(p.rotate) })
    })
    return [{ name: `${baseName(file!.name)}-numbered.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFile(null) }} />
  if (!file) return <FileDrop accept="application/pdf,.pdf" onFiles={f => setFile(f[0])} />
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => setFile(null)}>Change</button></div>
        <div className="field">Position
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, maxWidth: 420 }}>
            {POS.map(p => <button key={p} className={`btn btn-sm ${pos === p ? 'btn-primary' : 'btn-outline'}`} onClick={() => setPos(p)} style={{ textTransform: 'capitalize' }}>{p.replace('-', ' ')}</button>)}
          </div>
        </div>
        <div className="field">Format<div className="seg">{(Object.keys(FORMATS) as Fmt[]).map(f => <button key={f} className={fmt === f ? 'on' : ''} onClick={() => setFmt(f)}>{FORMATS[f]}</button>)}</div></div>
        <div className="grid-2">
          <label className="field">Start at<input className="input" type="number" min={0} value={start} onChange={e => setStart(+e.target.value || 0)} /></label>
          <label className="field">Text size<input className="input" type="number" min={6} max={48} value={size} onChange={e => setSize(+e.target.value || 11)} /></label>
          <label className="field">Distance from edge (mm)<input className="input" type="number" min={2} max={50} value={margin} onChange={e => setMargin(+e.target.value || 10)} /></label>
          <label className="field">Colour<input className="input" type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={skipFirst} onChange={e => setSkipFirst(e.target.checked)} /> Don't number the first page (cover)</label>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Add page numbers</button></div>
      </div>
      {job.busy && <Progress />}
    </div>
  )
}

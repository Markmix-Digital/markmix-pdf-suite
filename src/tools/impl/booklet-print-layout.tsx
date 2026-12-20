import { useState } from 'react'
import { PDFDocument, rgb } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, pdfBlob, readBytes } from '../../lib/files'
import { drawFitted, mm, PAPER, type Paper } from '../../lib/pdfdraw'

type Mode = 'booklet' | 2 | 4 | 8

function grid(mode: Mode): { cols: number; rows: number; landscape: boolean } {
  if (mode === 'booklet' || mode === 2) return { cols: 2, rows: 1, landscape: true }
  if (mode === 4) return { cols: 2, rows: 2, landscape: false }
  return { cols: 4, rows: 2, landscape: true }
}

/** Saddle-stitch order: each sheet side holds two pages. -1 = blank. */
function bookletOrder(n: number): number[] {
  const total = Math.ceil(n / 4) * 4
  const at = (i: number) => (i < n ? i : -1)
  const order: number[] = []
  for (let s = 0; s < total / 4; s++) {
    order.push(at(total - 1 - 2 * s), at(2 * s))       // front: last, first
    order.push(at(2 * s + 1), at(total - 2 - 2 * s))   // back: second, second-last
  }
  return order
}

export default function BookletPrint() {
  const [file, setFile] = useState<File | null>(null)
  const [mode, setMode] = useState<Mode>('booklet')
  const [paper, setPaper] = useState<Paper>('A4')
  const [margin, setMargin] = useState(5)
  const [borders, setBorders] = useState(false)
  const job = useJob()

  const go = () => job.run(async p => {
    const bytes = await readBytes(file!)
    const src = await PDFDocument.load(bytes)
    const n = src.getPageCount()
    const order = mode === 'booklet' ? bookletOrder(n) : src.getPageIndices()
    const used = [...new Set(order.filter(i => i >= 0))]
    const out = await PDFDocument.create()
    const emb = await out.embedPdf(bytes, used)
    const map = new Map(used.map((idx, k) => [idx, emb[k]]))
    const { cols, rows, landscape } = grid(mode)
    const [pw, ph] = PAPER[paper]
    const W = landscape ? ph : pw, H = landscape ? pw : ph
    const per = cols * rows
    const m = mm(margin), gap = mm(margin)
    const cw = (W - 2 * m - (cols - 1) * gap) / cols
    const chh = (H - 2 * m - (rows - 1) * gap) / rows
    for (let s = 0; s < order.length; s += per) {
      p(s / order.length)
      const sheet = out.addPage([W, H])
      for (let k = 0; k < per && s + k < order.length; k++) {
        const idx = order[s + k]
        const c = k % cols, r = Math.floor(k / cols)
        const box = { x: m + c * (cw + gap), y: H - m - (r + 1) * chh - r * gap, w: cw, h: chh }
        if (borders) sheet.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 })
        if (idx >= 0) drawFitted(sheet, map.get(idx)!, src.getPage(idx).getRotation().angle, box)
      }
    }
    const label = mode === 'booklet' ? 'booklet' : `${mode}-up`
    job.setNote(mode === 'booklet'
      ? 'Print double-sided and choose “flip on short edge”. Then fold the stack in half and staple in the middle.'
      : `${per} pages on each ${paper} sheet.`)
    return [{ name: `${baseName(file!.name)}-${label}.pdf`, blob: pdfBlob(await out.save()) }]
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFile(null) }} />
  if (!file) return <FileDrop accept="application/pdf,.pdf" onFiles={f => setFile(f[0])} />
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => setFile(null)}>Change</button></div>
        <div className="field">Layout
          <div className="seg">
            {([['booklet', 'Booklet'], [2, '2 per sheet'], [4, '4 per sheet'], [8, '8 per sheet']] as [Mode, string][]).map(([v, l]) =>
              <button key={String(v)} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}>{l}</button>)}
          </div>
        </div>
        <div className="grid-2">
          <label className="field">Paper size
            <select className="select" value={paper} onChange={e => setPaper(e.target.value as Paper)}>{Object.keys(PAPER).map(k => <option key={k}>{k}</option>)}</select>
          </label>
          <label className="field">Margin & gap (mm)
            <input className="input" type="number" min={0} max={30} value={margin} onChange={e => setMargin(Math.max(0, Math.min(30, +e.target.value || 0)))} />
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={borders} onChange={e => setBorders(e.target.checked)} /> Draw thin borders (cutting guides)</label>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Create layout</button></div>
      </div>
      {job.busy && <Progress value={job.progress} />}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Camera, RotateCw, Trash2, ImagePlus } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { canvasToBlob, pdfBlob } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { detectCorners, filterPage, rotatePixels, warpPage, type Pt, type ScanFilter } from '../../lib/pixels'
import { PAPER } from '../../lib/pdfdraw'

type Shot = { id: number; canvas: HTMLCanvasElement; preview: string; corners: Pt[] }
let seq = 1

function CornerEditor({ shot, onChange }: { shot: Shot; onChange: (c: Pt[]) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef<number | null>(null)
  const move = (e: React.PointerEvent) => {
    if (dragging.current === null || !box.current) return
    const r = box.current.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    onChange(shot.corners.map((p, i) => (i === dragging.current ? [x, y] : p)) as Pt[])
  }
  const pts = shot.corners.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')
  return (
    <div ref={box} style={{ position: 'relative', display: 'inline-block', touchAction: 'none', maxWidth: '100%' }} onPointerMove={move} onPointerUp={() => (dragging.current = null)}>
      <img src={shot.preview} alt="" style={{ display: 'block', maxHeight: 520, maxWidth: '100%' }} draggable={false} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
        <polygon points={pts} fill="rgba(109,68,255,.18)" stroke="#6D44FF" strokeWidth={0.6} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
      </svg>
      {shot.corners.map(([x, y], i) => (
        <div key={i} onPointerDown={e => { (e.currentTarget.parentElement as HTMLElement).setPointerCapture(e.pointerId); dragging.current = i }}
          style={{ position: 'absolute', left: `calc(${x * 100}% - 14px)`, top: `calc(${y * 100}% - 14px)`, width: 28, height: 28, borderRadius: 99, background: 'rgba(255,255,255,.9)', border: '3px solid #6D44FF', cursor: 'grab' }} />
      ))}
    </div>
  )
}

export default function DocumentScanner() {
  const [shots, setShots] = useState<Shot[]>([])
  const [cur, setCur] = useState(0)
  const [filter, setFilter] = useState<ScanFilter>('clean')
  const [size, setSize] = useState<'A4' | 'Letter' | 'fit'>('A4')
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState('')
  const job = useJob()

  const add = async (files: File[]) => {
    setLoading(true)
    const added: Shot[] = []
    for (const f of files) {
      const bmp = await decodeImage(f)
      const canvas = bitmapToCanvas(bmp, 2600); bmp.close()
      const small = bitmapToCanvas(canvas, 900)
      added.push({ id: seq++, canvas, preview: small.toDataURL('image/jpeg', 0.85), corners: await detectCorners(canvas) })
      await tick()
    }
    setShots(s => { setCur(s.length); return [...s, ...added] })
    setLoading(false)
  }

  const shot = shots[cur]
  // Straightening and cleaning run in the background worker, so the page stays smooth.
  const process = async (s: Shot, maxSide = 2200) => filterPage(await warpPage(s.canvas, s.corners, maxSide), filter)

  // Live preview of the current page with the chosen filter.
  useEffect(() => {
    if (!shot) return
    let live = true
    const t = setTimeout(async () => { const c = await process(shot, 700); if (live) setPreview(c.toDataURL('image/jpeg', 0.8)) }, 150)
    return () => { live = false; clearTimeout(t) }
  }, [shot, filter]) // eslint-disable-line

  const rotate = async () => {
    const x = shots[cur]
    if (!x) return
    const canvas = await rotatePixels(x.canvas)
    const m = x.corners.map(([px, py]) => [1 - py, px] as Pt)
    const next = { ...x, canvas, preview: bitmapToCanvas(canvas, 900).toDataURL('image/jpeg', 0.85), corners: m.slice(-1).concat(m.slice(0, 3)) }
    setShots(s => s.map((y, i) => (i === cur ? next : y)))
  }

  const make = () => job.run(async p => {
    const doc = await PDFDocument.create()
    for (let i = 0; i < shots.length; i++) {
      p(i / shots.length, `Page ${i + 1} of ${shots.length}…`); await tick()
      const c = await process(shots[i])
      const jpg = await doc.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', filter === 'bw' ? 0.8 : 0.88)).arrayBuffer()))
      let W: number, H: number
      if (size === 'fit') { W = c.width * 0.36; H = c.height * 0.36 } // ~200 dpi
      else { [W, H] = PAPER[size]; if (c.width > c.height) [W, H] = [H, W] }
      const s = Math.min(W / c.width, H / c.height)
      doc.addPage([W, H]).drawImage(jpg, { x: (W - c.width * s) / 2, y: (H - c.height * s) / 2, width: c.width * s, height: c.height * s })
    }
    return [{ name: `scan-${new Date().toISOString().slice(0, 10)}.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} note="Tip: run OCR PDF on your scan to make the text searchable and copyable." onReset={() => { job.reset(); setShots([]) }} />
  if (!shots.length) return <div className="stack">
    <FileDrop accept={IMAGE_ACCEPT} multiple camera onFiles={add} label="Take or add photos of your pages" hint="Put the page on a darker surface for the best edge detection." />
    {loading && <Progress label="Finding the page…" />}
  </div>

  return (
    <div className="stack">
      <div className="panel stack">
        <div className="row">
          <label className="btn btn-outline"><Camera size={17} /> Scan another page<input type="file" hidden accept="image/*" capture="environment" onChange={e => { e.target.files && add(Array.from(e.target.files)); e.target.value = '' }} /></label>
          <label className="btn btn-outline"><ImagePlus size={17} /> Add photos<input type="file" hidden multiple accept={IMAGE_ACCEPT} onChange={e => { e.target.files && add(Array.from(e.target.files)); e.target.value = '' }} /></label>
          <button className="btn btn-primary btn-lg" style={{ marginLeft: 'auto' }} disabled={job.busy} onClick={make}>Make PDF ({shots.length} page{shots.length > 1 ? 's' : ''})</button>
        </div>
        <div className="grid-2">
          <div className="field">Look
            <div className="seg">{([['clean', 'Clean document'], ['bw', 'Black & white'], ['gray', 'Grayscale'], ['original', 'Original colour']] as [ScanFilter, string][]).map(([v, l]) => <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{l}</button>)}</div>
          </div>
          <div className="field">Page size
            <div className="seg">{([['A4', 'A4'], ['Letter', 'Letter'], ['fit', 'Same as scan']] as const).map(([v, l]) => <button key={v} className={size === v ? 'on' : ''} onClick={() => setSize(v)}>{l}</button>)}</div>
          </div>
        </div>
        <ErrorNote error={job.error} />
      </div>
      {(job.busy || loading) && <Progress value={job.progress} label={loading ? 'Finding the page…' : job.label} />}
      {shot && <div className="panel stack">
        <div className="pager">
          <button className="btn btn-sm btn-outline" disabled={cur <= 0} onClick={() => setCur(cur - 1)}>‹</button>
          Page {cur + 1} of {shots.length}
          <button className="btn btn-sm btn-outline" disabled={cur >= shots.length - 1} onClick={() => setCur(cur + 1)}>›</button>
          <button className="btn btn-sm btn-outline" onClick={rotate} aria-label="Rotate"><RotateCw size={15} /></button>
          <button className="btn btn-sm btn-outline" aria-label="Delete page" onClick={() => { setShots(s => s.filter((_, i) => i !== cur)); setCur(c => Math.max(0, c - 1)) }}><Trash2 size={15} /></button>
        </div>
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div style={{ textAlign: 'center' }}>
            <div className="status" style={{ marginBottom: 6 }}>Drag the 4 corners to the page edges</div>
            <CornerEditor shot={shot} onChange={corners => setShots(s => s.map((x, i) => (i === cur ? { ...x, corners } : x)))} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <div className="status" style={{ marginBottom: 6 }}>Result</div>
            {preview && <img src={preview} alt="Scanned page preview" style={{ maxHeight: 520, maxWidth: '100%', boxShadow: 'var(--shadow)', background: '#fff' }} />}
          </div>
        </div>
      </div>}
    </div>
  )
}

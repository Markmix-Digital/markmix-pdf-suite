import { useEffect, useRef, useState } from 'react'
import { PDFDocument, rgb } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { canvasToBlob, pdfBlob } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { mm } from '../../lib/pdfdraw'
import { BG_SIZES, flattenOn, preloadPeopleModel, removeBackground } from '../../lib/bgremove'

const PRESETS = [
  { id: '35x45', label: '35 × 45 mm', hint: 'Most passports and visas (UK, EU/Schengen, Ghana, Nigeria and many more)', w: 35, h: 45 },
  { id: '2x2', label: '2 × 2 inch (51 × 51 mm)', hint: 'USA and India passports and visas', w: 51, h: 51 },
  { id: '50x70', label: '50 × 70 mm', hint: 'Canada passport', w: 50, h: 70 },
  { id: '33x48', label: '33 × 48 mm', hint: 'China visa', w: 33, h: 48 },
  { id: '30x40', label: '30 × 40 mm', hint: 'ID cards, school and staff IDs', w: 30, h: 40 },
  { id: 'custom', label: 'Custom size', hint: 'Enter your own size', w: 35, h: 45 }
]
const BGS = [['original', 'Keep original'], ['#FFFFFF', 'White'], ['#DCE9F7', 'Light blue'], ['#E6E6E6', 'Light grey'], ['#3B6FD8', 'Blue']] as const
const SHEETS = { A4: [210, 297], '4×6 in photo paper': [101.6, 152.4], '5×7 in photo paper': [127, 177.8] } as const
const DPI = 300

export default function PassportPhoto() {
  const [bmp, setBmp] = useState<ImageBitmap | null>(null)
  const [preview, setPreview] = useState('')
  const [preset, setPreset] = useState(PRESETS[0])
  const [cw, setCw] = useState(35)
  const [ch, setCh] = useState(45)
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const [bg, setBg] = useState<string>('#FFFFFF')
  const [sheet, setSheet] = useState<keyof typeof SHEETS>('A4')
  const [copies, setCopies] = useState(0)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const job = useJob()

  const W = preset.id === 'custom' ? cw : preset.w
  const H = preset.id === 'custom' ? ch : preset.h
  const FW = 280, FH = (FW * H) / W // frame size on screen
  const base = bmp ? Math.max(FW / bmp.width, FH / bmp.height) : 1 // "cover" scale
  const s = base * zoom

  // Keep the photo covering the frame.
  const clamp = (o: { x: number; y: number }) => bmp ? ({
    x: Math.min(0, Math.max(FW - bmp.width * s, o.x)),
    y: Math.min(0, Math.max(FH - bmp.height * s, o.y))
  }) : o
  useEffect(() => { if (bmp) setOff(clamp({ x: (FW - bmp.width * s) / 2, y: (FH - bmp.height * s) / 2 })) }, [bmp, W, H]) // eslint-disable-line
  useEffect(() => { setOff(o => clamp(o)) }, [zoom]) // eslint-disable-line
  // Most people want a new background: get the small portrait AI ready while they line up the photo.
  useEffect(() => {
    const c = (navigator as any).connection
    if (bmp && bg !== 'original' && !c?.saveData && !/2g/.test(c?.effectiveType ?? '')) preloadPeopleModel()
  }, [bmp, bg])

  const crop = async () => {
    const pxW = Math.round((W / 25.4) * DPI), pxH = Math.round((H / 25.4) * DPI)
    const c = document.createElement('canvas'); c.width = pxW; c.height = pxH
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'
    const k = pxW / FW
    g.fillStyle = '#fff'; g.fillRect(0, 0, pxW, pxH)
    g.drawImage(bmp!, off.x * k, off.y * k, bmp!.width * s * k, bmp!.height * s * k)
    return c
  }

  const make = () => job.run(async p => {
    let photo = await crop()
    if (bg !== 'original') {
      p(0.1, 'Removing background…')
      const cut = await removeBackground(await canvasToBlob(photo, 'image/png'), p, 'people')
      photo = await flattenOn(cut, bg)
    }
    p(0.9, 'Making print sheet…')
    const jpg = await canvasToBlob(photo, 'image/jpeg', 0.95)
    const doc = await PDFDocument.create()
    const [SW, SH] = SHEETS[sheet]
    const page = doc.addPage([mm(SW), mm(SH)])
    const img = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
    const margin = 5, gap = 2
    const cols = Math.max(1, Math.floor((SW - 2 * margin + gap) / (W + gap)))
    const rows = Math.max(1, Math.floor((SH - 2 * margin + gap) / (H + gap)))
    const n = copies > 0 ? Math.min(copies, cols * rows) : cols * rows
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols)
      const x = mm(margin + c * (W + gap)), y = mm(SH - margin - H - r * (H + gap))
      page.drawImage(img, { x, y, width: mm(W), height: mm(H) })
      page.drawRectangle({ x, y, width: mm(W), height: mm(H), borderColor: rgb(0.75, 0.75, 0.75), borderWidth: 0.3 })
    }
    job.setNote(`${n} photos of ${W} × ${H} mm on ${sheet}. Print at 100% / “Actual size” (not “Fit to page”) so the photos come out the right size.`)
    return [
      { name: `passport-photos-${W}x${H}mm-${sheet.split(' ')[0]}.pdf`, blob: pdfBlob(await doc.save()) },
      { name: `passport-photo-${W}x${H}mm.jpg`, blob: jpg }
    ]
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => job.reset()} />
  if (!bmp) return (
    <div className="stack">
      <FileDrop accept={IMAGE_ACCEPT} camera onFiles={async f => {
        const b = await decodeImage(f[0])
        const c = bitmapToCanvas(b, 1400)
        setPreview(URL.createObjectURL(await canvasToBlob(c, 'image/jpeg', 0.9)))
        setBmp(b)
      }} hint="Use a clear, front-facing photo in good light. Face the camera, neutral expression." />
    </div>
  )

  const imgStyle = { position: 'absolute' as const, left: off.x, top: off.y, width: bmp.width * s, height: bmp.height * s, maxWidth: 'none', pointerEvents: 'none' as const }
  return (
    <div className="stack">
      <div className="panel stack">
        <label className="field">Photo size
          <select className="select" value={preset.id} onChange={e => setPreset(PRESETS.find(p => p.id === e.target.value)!)}>
            {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label} — {p.hint}</option>)}
          </select>
        </label>
        {preset.id === 'custom' && <div className="grid-2">
          <label className="field">Width (mm)<input className="input" type="number" min={15} max={100} value={cw} onChange={e => setCw(Math.max(15, +e.target.value || 35))} /></label>
          <label className="field">Height (mm)<input className="input" type="number" min={15} max={100} value={ch} onChange={e => setCh(Math.max(15, +e.target.value || 45))} /></label>
        </div>}
        <div className="note">Always check the exact photo rules of the office you're applying to.</div>
      </div>

      <div className="panel stack" style={{ alignItems: 'center' }}>
        <div className="status">Drag the photo and zoom so the head fits inside the oval: top of the head near the top line, chin near the bottom line.</div>
        <div ref={frame} style={{ position: 'relative', width: FW, height: FH, overflow: 'hidden', borderRadius: 4, touchAction: 'none', cursor: 'grab', background: '#ddd', margin: '0 auto' }}
          onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y } }}
          onPointerMove={e => { const d = drag.current; if (d) setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })) }}
          onPointerUp={() => (drag.current = null)}>
          <img src={preview} alt="" draggable={false} style={imgStyle} />
          <svg width={FW} height={FH} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <ellipse cx={FW / 2} cy={FH * 0.45} rx={FW * 0.3} ry={FH * 0.33} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="6 4" />
            <line x1={0} x2={FW} y1={FH * 0.1} y2={FH * 0.1} stroke="#FF6B4A" strokeWidth={1.5} />
            <line x1={0} x2={FW} y1={FH * 0.79} y2={FH * 0.79} stroke="#FF6B4A" strokeWidth={1.5} />
          </svg>
        </div>
        <label className="field" style={{ width: FW }}>Zoom<input type="range" min={1} max={4} step={0.01} value={zoom} onChange={e => setZoom(+e.target.value)} /></label>
      </div>

      <div className="panel stack">
        <div className="field">Background
          <div className="row">{BGS.map(([v, l]) => <button key={v} className={`btn btn-sm ${bg === v ? 'btn-primary' : 'btn-outline'}`} onClick={() => setBg(v)}>{l}</button>)}</div>
          {bg !== 'original' && <span className="hint">Uses AI to replace the background. The model (about {BG_SIZES.people}) downloads once.</span>}
        </div>
        <div className="grid-2">
          <label className="field">Print on
            <select className="select" value={sheet} onChange={e => setSheet(e.target.value as keyof typeof SHEETS)}>{Object.keys(SHEETS).map(k => <option key={k}>{k}</option>)}</select>
          </label>
          <label className="field">Number of photos <span className="hint">0 = fill the page</span>
            <input className="input" type="number" min={0} max={60} value={copies} onChange={e => setCopies(Math.max(0, +e.target.value || 0))} />
          </label>
        </div>
        <ErrorNote error={job.error} />
        <div className="row">
          <button className="btn btn-primary btn-lg" disabled={job.busy} onClick={make}>Create photos</button>
          <button className="btn btn-outline" onClick={() => { bmp.close(); URL.revokeObjectURL(preview); setBmp(null); setZoom(1) }}>Use another photo</button>
        </div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../lib/image'

type Mode = 'draw' | 'type' | 'upload'
const FONTS = ["'Segoe Script', 'Brush Script MT', 'Lucida Handwriting', cursive", "'Lucida Handwriting', 'Apple Chancery', cursive", "Georgia, 'Times New Roman', serif"]

/** Trim empty space around a drawing and return a transparent PNG. */
function trimCanvas(c: HTMLCanvasElement): HTMLCanvasElement | null {
  const g = c.getContext('2d')!
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height)
  let x0 = width, y0 = height, x1 = -1, y1 = -1
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  if (x1 < 0) return null
  const pad = 6
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 1 + pad * 2; out.height = y1 - y0 + 1 + pad * 2
  out.getContext('2d')!.drawImage(c, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

export function SignaturePad({ onDone, onCancel }: { onDone: (png: string) => void; onCancel?: () => void }) {
  const [mode, setMode] = useState<Mode>('draw')
  const [name, setName] = useState('')
  const [font, setFont] = useState(0)
  const [color, setColor] = useState('#0B1E5B')
  const [err, setErr] = useState('')
  const pad = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  useEffect(() => {
    const c = pad.current
    if (!c) return
    const r = window.devicePixelRatio || 1
    c.width = c.clientWidth * r; c.height = c.clientHeight * r
    const g = c.getContext('2d')!
    g.scale(r, r); g.lineCap = 'round'; g.lineJoin = 'round'
  }, [mode])

  const pos = (e: React.PointerEvent) => { const b = pad.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const down = (e: React.PointerEvent) => {
    pad.current!.setPointerCapture(e.pointerId); drawing.current = true
    const g = pad.current!.getContext('2d')!; const [x, y] = pos(e)
    g.strokeStyle = color; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y)
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const g = pad.current!.getContext('2d')!; const [x, y] = pos(e)
    g.lineWidth = Math.max(1.6, Math.min(3.4, 3.4 - Math.hypot(e.movementX, e.movementY) / 12))
    g.lineTo(x, y); g.stroke(); g.beginPath(); g.moveTo(x, y)
  }
  const clear = () => { const c = pad.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height) }

  const finish = async (file?: File) => {
    setErr('')
    let out: HTMLCanvasElement | null = null
    if (mode === 'draw') out = trimCanvas(pad.current!)
    if (mode === 'type') {
      if (!name.trim()) return setErr('Type your name first.')
      const c = document.createElement('canvas'); c.width = 1200; c.height = 300
      const g = c.getContext('2d')!; g.fillStyle = color; g.font = `120px ${FONTS[font]}`; g.textBaseline = 'middle'
      g.fillText(name, 20, 150); out = trimCanvas(c)
    }
    if (mode === 'upload' && file) {
      const bmp = await decodeImage(file); const c = bitmapToCanvas(bmp, 1200); bmp.close()
      // Make a white paper background transparent.
      const g = c.getContext('2d')!; const im = g.getImageData(0, 0, c.width, c.height)
      for (let i = 0; i < im.data.length; i += 4) { const l = (im.data[i] + im.data[i + 1] + im.data[i + 2]) / 3; if (l > 200) im.data[i + 3] = 0; else if (l > 150) im.data[i + 3] = Math.round(((200 - l) / 50) * 255) }
      g.putImageData(im, 0, 0); out = trimCanvas(c)
    }
    if (!out) return setErr(mode === 'draw' ? 'Draw your signature first.' : 'Could not read the signature.')
    onDone(out.toDataURL('image/png'))
  }

  return (
    <div className="panel stack">
      <div className="seg">{(['draw', 'type', 'upload'] as Mode[]).map(m => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'draw' ? 'Draw' : m === 'type' ? 'Type' : 'Upload photo'}</button>)}</div>
      {mode !== 'upload' && <div className="row">{['#0B1E5B', '#000000', '#1F6FD1', '#B00020'].map(c => <button key={c} aria-label={`Colour ${c}`} onClick={() => setColor(c)} style={{ width: 30, height: 30, borderRadius: 99, background: c, border: color === c ? '3px solid var(--brand)' : '2px solid var(--border)', cursor: 'pointer' }} />)}</div>}
      {mode === 'draw' && <>
        <canvas ref={pad} style={{ width: '100%', height: 180, background: '#fff', borderRadius: 12, border: '1px solid var(--border)', touchAction: 'none' }}
          onPointerDown={down} onPointerMove={move} onPointerUp={() => (drawing.current = false)} />
        <div className="row"><button className="btn btn-sm btn-outline" onClick={clear}>Clear</button><span className="status">Sign with your finger, mouse or pen.</span></div>
      </>}
      {mode === 'type' && <>
        <input className="input" placeholder="Your full name" value={name} onChange={e => setName(e.target.value)} />
        <div className="stack" style={{ gap: 6 }}>{FONTS.map((f, i) => (
          <button key={i} onClick={() => setFont(i)} className="btn btn-outline" style={{ fontFamily: f, fontSize: 28, fontWeight: 400, color, justifyContent: 'flex-start', outline: font === i ? '2px solid var(--brand)' : undefined, background: '#fff' }}>{name || 'Your name'}</button>
        ))}</div>
      </>}
      {mode === 'upload' && <label className="field">Photo of your signature on white paper<input className="input" type="file" accept={IMAGE_ACCEPT} onChange={e => e.target.files?.[0] && finish(e.target.files[0])} /></label>}
      {err && <div className="note err">{err}</div>}
      <div className="row">
        {mode !== 'upload' && <button className="btn btn-primary" onClick={() => finish()}>Use this signature</button>}
        {onCancel && <button className="btn btn-outline" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  )
}

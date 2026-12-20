import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, canvasToBlob, formatBytes, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage } from '../../lib/image'

type Fmt = 'jpg' | 'png' | 'webp'
type Resize = 'none' | 'percent' | 'max' | 'exact'
const MIME: Record<Fmt, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

async function encode(c: HTMLCanvasElement, fmt: Fmt, quality: number, targetKB: number) {
  if (fmt === 'png' || !targetKB) return canvasToBlob(c, MIME[fmt], quality)
  // Find the best quality that fits under the target size.
  let lo = 0.05, hi = 0.95, best: Blob | null = null
  for (let i = 0; i < 8; i++) {
    const q = (lo + hi) / 2
    const b = await canvasToBlob(c, MIME[fmt], q)
    if (b.size / 1024 <= targetKB) { best = b; lo = q } else hi = q
  }
  return best ?? canvasToBlob(c, MIME[fmt], 0.05)
}

export default function ImageConverter() {
  const [files, setFiles] = useState<File[]>([])
  const [fmt, setFmt] = useState<Fmt>('jpg')
  const [quality, setQuality] = useState(85)
  const [resize, setResize] = useState<Resize>('none')
  const [percent, setPercent] = useState(50)
  const [maxPx, setMaxPx] = useState(1600)
  const [exactW, setExactW] = useState(1080)
  const [exactH, setExactH] = useState(1080)
  const [targetKB, setTargetKB] = useState(0)
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    let before = 0, after = 0
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Converting ${files[i].name}…`); await tick()
      const bmp = await decodeImage(files[i])
      let w = bmp.width, h = bmp.height
      if (resize === 'percent') { w = Math.round((w * percent) / 100); h = Math.round((h * percent) / 100) }
      if (resize === 'max') { const s = Math.min(1, maxPx / Math.max(w, h)); w = Math.round(w * s); h = Math.round(h * s) }
      if (resize === 'exact') { w = exactW; h = exactH }
      const c = document.createElement('canvas')
      c.width = Math.max(1, w); c.height = Math.max(1, h)
      const g = c.getContext('2d')!
      if (fmt === 'jpg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h) }
      g.imageSmoothingQuality = 'high'
      if (resize === 'exact') {
        // Fill the exact size without stretching (centre crop).
        const s = Math.max(w / bmp.width, h / bmp.height)
        g.drawImage(bmp, (w - bmp.width * s) / 2, (h - bmp.height * s) / 2, bmp.width * s, bmp.height * s)
      } else g.drawImage(bmp, 0, 0, w, h)
      bmp.close()
      const blob = await encode(c, fmt, quality / 100, targetKB)
      before += files[i].size; after += blob.size
      out.push({ name: `${baseName(files[i].name)}.${fmt}`, blob })
    }
    job.setNote(`${formatBytes(before)} → ${formatBytes(after)}`)
    return out
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept={IMAGE_ACCEPT} multiple camera onFiles={setFiles} hint="JPG, PNG, WebP, HEIC (iPhone), GIF, BMP and more." />
  const webpOk = document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="field">Convert to
          <div className="seg">{(['jpg', 'png', 'webp'] as Fmt[]).filter(f => f !== 'webp' || webpOk).map(f => <button key={f} className={fmt === f ? 'on' : ''} onClick={() => setFmt(f)}>{f.toUpperCase()}</button>)}</div>
        </div>
        {fmt !== 'png' && <div className="grid-2">
          <label className="field">Quality: {quality}%<input type="range" min={10} max={100} value={quality} disabled={!!targetKB} onChange={e => setQuality(+e.target.value)} /></label>
          <label className="field">Or make each file under (KB) <span className="hint">0 = off. Handy for forms that limit upload size.</span><input className="input" type="number" min={0} value={targetKB} onChange={e => setTargetKB(Math.max(0, +e.target.value || 0))} /></label>
        </div>}
        <div className="field">Resize
          <div className="seg">{([['none', 'Keep size'], ['percent', 'By %'], ['max', 'Max side'], ['exact', 'Exact size']] as [Resize, string][]).map(([v, l]) => <button key={v} className={resize === v ? 'on' : ''} onClick={() => setResize(v)}>{l}</button>)}</div>
        </div>
        {resize === 'percent' && <label className="field">{percent}% of original<input type="range" min={5} max={200} value={percent} onChange={e => setPercent(+e.target.value)} /></label>}
        {resize === 'max' && <label className="field">Longest side (px)<input className="input" type="number" min={16} value={maxPx} onChange={e => setMaxPx(+e.target.value || 1600)} /></label>}
        {resize === 'exact' && <div className="grid-2">
          <label className="field">Width (px)<input className="input" type="number" min={16} value={exactW} onChange={e => setExactW(+e.target.value || 1080)} /></label>
          <label className="field">Height (px)<input className="input" type="number" min={16} value={exactH} onChange={e => setExactH(+e.target.value || 1080)} /></label>
        </div>}
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert {files.length > 1 ? `${files.length} images` : 'image'}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { BeforeAfter } from '../../components/BeforeAfter'
import { useJob, tick } from '../../components/useJob'
import { baseName, canvasToBlob, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { autoLevels, denoise, resizeTo, sharpen, upscaleAI, vibrance } from '../../lib/enhance'

type Opts = { light: boolean; noise: boolean; sharp: boolean; ai: boolean; enlarge: 1 | 2 | 4 }
const AUTO: Opts = { light: true, noise: true, sharp: true, ai: true, enlarge: 1 }

export default function ImageEnhancer() {
  const [file, setFile] = useState<File | null>(null)
  const [opts, setOpts] = useState<Opts>(AUTO)
  const [view, setView] = useState<{ before: string; after: string; blob: Blob; w: number; h: number } | null>(null)
  const [out, setOut] = useState<OutFile[]>([])
  const job = useJob()
  const set = (k: keyof Opts, v: any) => setOpts(o => ({ ...o, [k]: v }))

  const run = () => job.run(async p => {
    p(0.02, 'Opening photo…')
    const bmp = await decodeImage(file!)
    // Keep AI work within what phones can handle.
    const limit = opts.enlarge === 4 ? 900 : opts.enlarge === 2 ? 1600 : opts.ai ? 1000 : 4000
    let c = bitmapToCanvas(bmp, limit)
    bmp.close()
    const before = URL.createObjectURL(await canvasToBlob(c, 'image/jpeg', 0.92))
    const w0 = c.width, h0 = c.height
    if (opts.noise) { p(0.08, 'Removing noise…'); await tick(); denoise(c) }
    if (opts.light) { p(0.14, 'Fixing light and colour…'); await tick(); autoLevels(c, 0.85); vibrance(c) }
    if (opts.ai || opts.enlarge > 1) {
      const scale = opts.enlarge === 4 ? 4 : 2
      p(0.2, 'AI is restoring details…')
      const up = await upscaleAI(c, scale, v => p(0.2 + v * 0.7, `AI is restoring details… ${Math.round(v * 100)}%`))
      c = opts.enlarge === 1 ? resizeTo(up, w0, h0) : up
    }
    if (opts.sharp) { p(0.94, 'Sharpening…'); await tick(); sharpen(c, opts.ai ? 0.45 : 0.8) }
    const blob = await canvasToBlob(c, 'image/jpeg', 0.93)
    setView({ before, after: URL.createObjectURL(blob), blob, w: c.width, h: c.height })
  })

  if (out.length) return <Result files={out} onReset={() => { setOut([]); setView(null); setFile(null); job.reset() }} />
  if (!file) return (
    <div className="stack">
      <FileDrop accept={IMAGE_ACCEPT} camera onFiles={f => setFile(f[0])} />
      <div className="note">The AI part uses a small model (about 1 MB) that downloads once. Everything happens on your device.</div>
    </div>
  )
  const box = (k: 'light' | 'noise' | 'sharp' | 'ai', label: string, hint: string) => (
    <label className="file-item" style={{ cursor: 'pointer' }}>
      <input type="checkbox" checked={opts[k]} onChange={e => set(k, e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--brand)' }} />
      <span><strong>{label}</strong><br /><span className="status">{hint}</span></span>
    </label>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => { setFile(null); setView(null) }}>Change</button></div>
        <div className="row"><button className="btn btn-sm btn-outline" onClick={() => setOpts(AUTO)}>✨ Auto enhance (recommended)</button></div>
        <div className="grid-2">
          {box('ai', 'AI detail restore', 'Fixes WhatsApp blur and soft, blocky photos')}
          {box('noise', 'Remove noise & grain', 'Cleans dark and night photos')}
          {box('light', 'Fix light & colour', 'Brightens dull photos and balances colour')}
          {box('sharp', 'Sharpen', 'Makes edges and text crisper')}
        </div>
        <div className="field">Size
          <div className="seg">{([[1, 'Keep same size'], [2, 'Enlarge 2×'], [4, 'Enlarge 4×']] as [1 | 2 | 4, string][]).map(([v, l]) => <button key={v} className={opts.enlarge === v ? 'on' : ''} onClick={() => set('enlarge', v)}>{l}</button>)}</div>
        </div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={run}>{view ? 'Enhance again' : 'Enhance photo'}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
      {view && !job.busy && <div className="panel stack">
        <BeforeAfter before={view.before} after={view.after} />
        <div className="status">Result: {view.w} × {view.h} px. Drag the slider to compare.</div>
        <div><button className="btn btn-primary btn-lg" onClick={() => setOut([{ name: `${baseName(file.name)}-enhanced.jpg`, blob: view.blob }])}>Save photo</button></div>
      </div>}
    </div>
  )
}

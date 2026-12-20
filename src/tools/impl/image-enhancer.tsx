import { useEffect, useRef, useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, ErrorNote } from '../../components/Result'
import { BeforeAfter } from '../../components/BeforeAfter'
import { baseName, canvasToBlob, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { enhancePixels } from '../../lib/pixels'
import { AI_MAX_SIDE, aiAvailable, cancelAI, preloadAI, resizeTo, upscaleAI } from '../../lib/enhance'

type Opts = { light: boolean; noise: boolean; sharp: boolean; clarity: boolean; ai: boolean; strength: number; enlarge: 1 | 2 | 4 }
const AUTO: Opts = { light: true, noise: true, sharp: true, clarity: true, ai: true, strength: 1, enlarge: 1 }
const saveData = () => !!(navigator as any).connection?.saveData

export default function ImageEnhancer() {
  const [file, setFile] = useState<File | null>(null)
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null)
  const [before, setBefore] = useState('')
  const [opts, setOpts] = useState<Opts>(AUTO)
  const [view, setView] = useState<{ after: string; blob: Blob; w: number; h: number; ai: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ v: number; label: string }>({ v: 0, label: '' })
  const [error, setError] = useState('')
  const [out, setOut] = useState<OutFile[]>([])
  const run = useRef(0)

  // The AI engine is small (~2 MB): get it ready in the background as soon as the tool opens.
  useEffect(() => { if (!saveData()) preloadAI().catch(() => {}) }, [])

  const open = async (f: File) => {
    setError(''); setView(null); setFile(f)
    try {
      const bmp = await decodeImage(f)
      const c = bitmapToCanvas(bmp, 4000); bmp.close()
      setBefore(URL.createObjectURL(await canvasToBlob(c, 'image/jpeg', 0.9)))
      setSrc(c)
    } catch (e: any) { setError(e.message) }
  }

  const small = !!src && Math.max(src.width, src.height) <= AI_MAX_SIDE
  const useAI = (opts.ai && small) || opts.enlarge > 1

  // Re-run automatically whenever the photo or a setting changes.
  useEffect(() => {
    if (!src) return
    const id = ++run.current
    cancelAI()
    const t = setTimeout(async () => {
      setBusy(true); setError('')
      const step = (v: number, label: string) => { if (id === run.current) setProgress({ v, label }) }
      try {
        const show = async (c: HTMLCanvasElement, ai: boolean) => {
          if (id !== run.current) return
          const blob = await canvasToBlob(c, 'image/jpeg', 0.93)
          setView(v => { if (v) URL.revokeObjectURL(v.after); return { after: URL.createObjectURL(blob), blob, w: c.width, h: c.height, ai } })
        }
        // 1. The quick fixes first: a result in a second or two, ready to save.
        step(0.15, 'Enhancing…')
        const quick = await enhancePixels(resizeTo(src, src.width, src.height), { noise: opts.noise, light: opts.light, sharp: opts.sharp, clarity: opts.clarity, strength: opts.strength })
        if (opts.enlarge === 1 || !useAI) await show(quick, false)
        let c = quick
        // Let the quick result appear on screen before the AI starts.
        await new Promise(r => setTimeout(r, 60))
        if (useAI && !(await aiAvailable())) {
          if (opts.enlarge > 1) { const k = opts.enlarge; await show(resizeTo(quick, quick.width * k, quick.height * k), false) }
          if (id === run.current) setError('AI detail restore needs a phone or computer with graphics support, so it was skipped. The quick fixes were applied.')
        } else if (useAI) {
          // 2. Then the AI improves it further; the quick result stays usable meanwhile.
          c = resizeTo(src, src.width, src.height)
          const w0 = c.width, h0 = c.height
          // Clean noise first, so the AI restores detail instead of sharpening grain.
          if (opts.noise) c = await enhancePixels(c, { noise: true, light: false, sharp: false, clarity: false, strength: opts.strength })
          const scale = opts.enlarge === 4 ? 4 : 2
          // Keep the AI step quick on phones.
          const limit = scale === 4 ? 700 : 1200
          if (Math.max(c.width, c.height) > limit) { const k = limit / Math.max(c.width, c.height); c = resizeTo(c, Math.round(c.width * k), Math.round(c.height * k)) }
          step(0.2, opts.enlarge === 1 ? 'Ready to save. AI is now restoring finer details…' : 'Starting the AI…')
          const started = Date.now()
          let done = 0
          // Too slow on this device (would take over ~90 s)? Stop and keep the quick result.
          const watch = setInterval(() => {
            const secs = (Date.now() - started) / 1000
            if (secs > 15 && (done === 0 || secs / done > 90)) cancelAI()
          }, 3000)
          const up = await upscaleAI(c, scale, v => {
            done = v
            step(0.2 + v * 0.75, `${opts.enlarge === 1 ? 'Ready to save. ' : ''}AI is restoring details… ${Math.round(v * 100)}%`)
          }).finally(() => clearInterval(watch))
          c = opts.enlarge === 1 ? resizeTo(up, w0, h0) : up
          c = await enhancePixels(c, { noise: false, light: opts.light, sharp: opts.sharp, clarity: opts.clarity, strength: opts.strength * 0.7 })
          await show(c, true)
        }
      } catch (e: any) {
        if (e?.message === 'cancelled') { if (id === run.current) setError('AI detail restore is too slow on this device, so we kept the quick result. It is ready to save.'); return }
        if (id === run.current) setError(/model|fetch|load/i.test(e?.message ?? '') ? 'The AI could not load. Check your connection, or turn off “AI detail restore”.' : (e?.message || 'Something went wrong'))
      } finally {
        if (id === run.current) setBusy(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [src, opts]) // eslint-disable-line

  const set = (k: keyof Opts, v: any) => setOpts(o => ({ ...o, [k]: v }))
  const reset = () => { setOut([]); setView(null); setFile(null); setSrc(null) }

  if (out.length) return <Result files={out} onReset={reset} />
  if (!file) return <FileDrop accept={IMAGE_ACCEPT} camera onFiles={f => open(f[0])} hint="Blurry WhatsApp photos, dark pictures, old or noisy shots. Everything happens on your device." />

  const box = (k: 'light' | 'noise' | 'sharp' | 'clarity' | 'ai', label: string, hint: string, disabled = false) => (
    <label className="file-item" style={{ cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1 }}>
      <input type="checkbox" disabled={disabled} checked={opts[k] as boolean} onChange={e => set(k, e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--brand)' }} />
      <span><strong>{label}</strong><br /><span className="status">{hint}</span></span>
    </label>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        {busy && <div className="stack" style={{ gap: 6 }}><div className="status">{progress.label || 'Enhancing…'}</div><div className="progress"><div style={{ width: `${Math.round(progress.v * 100)}%` }} /></div></div>}
        <ErrorNote error={error} />
        {before && <BeforeAfter before={before} after={view?.after ?? before} />}
        {view && <div className="status">Result: {view.w} × {view.h} px{view.ai ? ' · AI restored' : ''}. Drag the slider to compare.</div>}
        <div className="row">
          <button className="btn btn-primary btn-lg" disabled={!view} onClick={() => view && setOut([{ name: `${baseName(file.name)}-enhanced.jpg`, blob: view.blob }])}>Save photo</button>
          <button className="btn btn-outline" onClick={reset}>Use another photo</button>
        </div>
      </div>
      <div className="panel stack">
        <div className="field">Strength
          <div className="seg">{([[0.6, 'Gentle'], [1, 'Normal'], [1.5, 'Strong']] as [number, string][]).map(([v, l]) => <button key={l} className={opts.strength === v ? 'on' : ''} onClick={() => set('strength', v)}>{l}</button>)}</div>
        </div>
        <div className="grid-2">
          {box('ai', 'AI detail restore', small ? 'Fixes WhatsApp blur and soft, blocky photos' : 'Not needed: this photo is already large and detailed', !small)}
          {box('light', 'Fix light & colour', 'Brightens dark photos and removes colour casts')}
          {box('clarity', 'Clarity', 'Brings out detail in flat or hazy photos')}
          {box('noise', 'Remove noise & grain', 'Cleans dark and night photos')}
          {box('sharp', 'Sharpen', 'Crisper edges and text')}
        </div>
        <div className="field">Size
          <div className="seg">{([[1, 'Keep same size'], [2, 'Enlarge 2× (AI)'], [4, 'Enlarge 4× (AI)']] as [1 | 2 | 4, string][]).map(([v, l]) => <button key={v} className={opts.enlarge === v ? 'on' : ''} onClick={() => set('enlarge', v)}>{l}</button>)}</div>
        </div>
        <div className="row"><button className="btn btn-sm btn-outline" onClick={() => setOpts(AUTO)}>Reset to Auto</button><span className="status">Changes apply automatically.</span></div>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Download, Share2, RotateCcw, ArrowRight } from 'lucide-react'
import { t } from '../i18n'
import { downloadBlob, formatBytes, zipFiles, type OutFile } from '../lib/files'
import { handOff } from '../lib/handoff'
import { nextToolsFor, useSuite } from '../tools/registry'
import { SupportCard } from './SupportCard'

export function Result({ files, onReset, note }: { files: OutFile[]; onReset: () => void; note?: string }) {
  const nav = useNavigate()
  const { config, info } = useSuite()
  const [busy, setBusy] = useState(false)
  if (!files.length) return null
  const shareable = typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
  const asFiles = () => files.map(f => new File([f.blob], f.name, { type: f.blob.type }))
  const next = (files.length >= 1 ? nextToolsFor(files[0].blob.type) : []).map(n => info(n.slug)!).filter(n => n && n.show && n.available)

  const share = async () => {
    try {
      const fs = asFiles()
      if (navigator.canShare({ files: fs })) await navigator.share({ files: fs, title: files[0].name })
    } catch { /* user cancelled */ }
  }
  const all = async () => {
    setBusy(true)
    try { downloadBlob(await zipFiles(files), 'markmix-files.zip') } finally { setBusy(false) }
  }

  return (
    <div className="panel result stack">
      <h3><CheckCircle2 size={22} /> {files.length > 1 ? t('result.readyMany') : t('result.ready')}</h3>
      {note && <p className="note" style={{ margin: 0 }}>{note}</p>}
      <div className="file-list">
        {files.map((f, i) => (
          <div className="file-item" key={i}>
            <span className="name">{f.name}</span>
            <span className="size">{formatBytes(f.blob.size)}</span>
            <button className="btn btn-sm btn-primary" onClick={() => downloadBlob(f.blob, f.name)}><Download size={15} /> {t('result.download')}</button>
          </div>
        ))}
      </div>
      <div className="row">
        {files.length > 1 && <button className="btn btn-primary" disabled={busy} onClick={all}><Download size={18} /> {t('result.downloadAll')}</button>}
        {shareable && <button className="btn btn-outline" onClick={share}><Share2 size={18} /> {t('result.share')}</button>}
        <button className="btn btn-outline" onClick={onReset}><RotateCcw size={18} /> {t('result.startOver')}</button>
      </div>
      {next.length > 0 && (
        <div>
          <div className="status">{t('result.next')}:</div>
          <div className="chain">
            {next.map(n => (
              <button key={n.slug} className="btn btn-sm btn-outline" onClick={() => { handOff(files); nav(`/${n.slug}`) }}>
                {n.name} <ArrowRight size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
      {config.support.onResults && <SupportCard compact />}
    </div>
  )
}

/** Live progress for any job: step name, percentage, time passed and time left, a bar that never looks frozen,
 *  the percentage in the tab title, and the screen kept awake (phones pause work when the screen turns off). */
export function Progress({ value, label, bare }: { value?: number; label?: string; bare?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const start = useRef(performance.now())
  const last = useRef({ v: -1, at: performance.now() })
  const [now, setNow] = useState(performance.now())
  const known = typeof value === 'number' && value > 0
  const v = Math.max(0, Math.min(1, value ?? 0))
  if (v !== last.current.v) last.current = { v, at: now }

  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 250)
    // Bring the progress into view (on phones it can be below the fold after pressing the button).
    const el = box.current
    if (el) { const r = el.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
    let lock: any = null
    ;(navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l }).catch(() => {})
    const title = document.title
    return () => { clearInterval(id); lock?.release?.().catch(() => {}); document.title = title }
  }, [])

  const elapsed = (now - start.current) / 1000
  const stalled = (now - last.current.at) / 1000
  // Between updates the bar creeps a little towards the next step, so long steps still visibly move.
  const shown = known ? Math.min(0.995, v + (Math.min(1, v + 0.12) - v) * (1 - Math.exp(-stalled / 6)) * 0.85) : 0
  const pct = Math.floor(shown * 100)
  const left = known && v >= 0.04 && elapsed > 2 ? Math.max(0, elapsed / v - elapsed) : null

  useEffect(() => {
    const base = document.title.replace(/^\(\d+%\) /, '')
    document.title = known ? `(${pct}%) ${base}` : base
  }, [pct, known])

  return (
    <div className={`${bare ? '' : 'panel '}stack job-progress`} ref={box} role="status" aria-live="polite">
      <div className="job-progress-top">
        <span className="job-progress-label"><span className="job-spinner" aria-hidden="true" />{label || t('common.working')}</span>
        {known && <strong className="job-progress-pct">{pct}%</strong>}
      </div>
      <div className={`progress ${known ? '' : 'progress-indeterminate'}`}><div style={known ? { width: `${Math.max(2, shown * 100)}%` } : undefined} /></div>
      <div className="job-progress-meta">
        <span>{fmtTime(elapsed)} so far</span>
        {left !== null && left > 1 && <span>about {fmtTime(left)} left</span>}
      </div>
      {stalled > 10 && <div className="status">Still working — this step takes longer on big files. Keep this page open.</div>}
    </div>
  )
}

const fmtTime = (s: number) => s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`

export function ErrorNote({ error }: { error: string }) {
  if (!error) return null
  return <div className="note err">{error}</div>
}

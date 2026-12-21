import { useState } from 'react'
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

export function Progress({ value, label }: { value?: number; label?: string }) {
  return (
    <div className="panel stack">
      <div className="status">{label ?? t('common.working')}</div>
      <div className="progress"><div style={{ width: `${Math.round((value ?? 0.15) * 100)}%` }} /></div>
    </div>
  )
}

export function ErrorNote({ error }: { error: string }) {
  if (!error) return null
  return <div className="note err">{error}</div>
}

import { useEffect, useRef, useState } from 'react'
import { Upload, Camera } from 'lucide-react'
import { t } from '../i18n'
import { takeHandOff } from '../lib/handoff'

type Props = {
  accept: string
  multiple?: boolean
  camera?: boolean
  label?: string
  hint?: string
  onFiles: (files: File[]) => void
}

export function matchesAccept(f: File, accept: string) {
  if (!accept || accept === '*' || accept === '*/*') return true
  const name = f.name.toLowerCase()
  return accept.split(',').map(s => s.trim().toLowerCase()).some(a =>
    a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? f.type.startsWith(a.slice(0, -1)) : f.type === a
  )
}

export function FileDrop({ accept, multiple, camera, label, hint, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [warn, setWarn] = useState('')

  const take = (list: FileList | File[] | null) => {
    if (!list) return
    const all = Array.from(list)
    const ok = all.filter(f => matchesAccept(f, accept))
    setWarn(ok.length < all.length ? `${all.length - ok.length} file(s) skipped — this tool doesn't accept that type.` : '')
    if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1))
  }

  // Pick up files passed from another tool or from the phone's share menu.
  useEffect(() => {
    const h = takeHandOff()
    if (h.length) take(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      className={`drop ${over ? 'over' : ''}`}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files) }}
      role="button"
      tabIndex={0}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
    >
      <Upload size={34} color="var(--brand)" />
      <h3>{label ?? (multiple ? t('drop.title') : t('drop.titleOne'))}</h3>
      <p>{hint ?? t('drop.private')}</p>
      <div className="row" onClick={e => e.stopPropagation()}>
        <button className="btn btn-primary btn-lg" onClick={() => input.current?.click()}>
          {multiple ? t('drop.choose') : t('drop.chooseOne')}
        </button>
        {camera && (
          <button className="btn btn-outline btn-lg" onClick={() => cam.current?.click()}>
            <Camera size={18} /> {t('drop.camera')}
          </button>
        )}
      </div>
      {warn && <p className="note warn" style={{ marginTop: 12 }}>{warn}</p>}
      <input ref={input} type="file" hidden accept={accept === "*" ? undefined : accept} multiple={multiple} onChange={e => { take(e.target.files); e.target.value = '' }} />
      {camera && <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={e => { take(e.target.files); e.target.value = '' }} />}
    </div>
  )
}

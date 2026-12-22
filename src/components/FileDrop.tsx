import { useCallback, useEffect, useRef, useState } from 'react'
import { Upload, Camera, ClipboardPaste } from 'lucide-react'
import { t } from '../i18n'
import { takeHandOff } from '../lib/handoff'
import { describeAccept, fitsAccept, normalizeFile } from '../lib/sniff'

type Props = {
  accept: string
  multiple?: boolean
  camera?: boolean
  label?: string
  hint?: string
  onFiles: (files: File[]) => void
}

/** Kept for older callers: does the file fit the accept list? (Prefer acceptFiles.) */
export function matchesAccept(f: File, accept: string) { return fitsAccept(f, accept) }

/** The files a tool can use, with their real type and name fixed (see lib/sniff). */
export async function acceptFiles(list: Iterable<File>, accept: string) {
  const all = await Promise.all(Array.from(list).map(normalizeFile))
  const ok = all.filter(f => fitsAccept(f, accept))
  return { ok, skipped: all.filter(f => !ok.includes(f)) }
}

/** How many drop boxes are on screen (a tool with its own "add more" box needs no extra button). */
let mounted = 0
const watchers = new Set<() => void>()
export const dropBoxesOnScreen = () => mounted
export function watchDropBoxes(f: () => void) { watchers.add(f); return () => { watchers.delete(f) } }

/** What the picker on this page takes, so "Add more files" and drops anywhere use the same rules. */
export const currentPicker: { accept: string; multiple: boolean } = { accept: '*', multiple: true }

/** Files dropped anywhere on the page, or pasted with Ctrl+V / ⌘V, go to the active picker. */
export function usePageDrop(enabled: boolean, onDrop: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; setDragging(true) }
    const over = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = 'copy' }
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false) }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault(); depth = 0; setDragging(false)
      if (e.dataTransfer?.files?.length) onDrop(Array.from(e.dataTransfer.files))
    }
    const paste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length) { e.preventDefault(); onDrop(files) }
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('paste', paste)
    }
  }, [enabled, onDrop])
  return dragging
}

export function DropOverlay({ show, multiple }: { show: boolean; multiple?: boolean }) {
  if (!show) return null
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div><Upload size={40} /><strong>{multiple ? 'Drop your files to add them' : 'Drop your file here'}</strong></div>
    </div>
  )
}

export function FileDrop({ accept, multiple, camera, label, hint, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const [warn, setWarn] = useState('')
  const [busy, setBusy] = useState(false)
  currentPicker.accept = accept
  currentPicker.multiple = !!multiple

  const take = useCallback(async (list: FileList | File[] | null) => {
    if (!list || !(list as ArrayLike<File>).length) return
    setBusy(true)
    const { ok, skipped } = await acceptFiles(Array.from(list), accept)
    setBusy(false)
    setWarn(skipped.length
      ? `${skipped.length === 1 ? `“${skipped[0].name}” isn't` : `${skipped.length} files aren't`} a type this tool can open. It takes ${describeAccept(accept)}.`
      : !multiple && ok.length > 1 ? 'This tool works on one file at a time, so the first one was used.' : '')
    if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1))
  }, [accept, multiple, onFiles])

  const dragging = usePageDrop(true, take)

  useEffect(() => {
    mounted++; watchers.forEach(f => f())
    return () => { mounted--; watchers.forEach(f => f()) }
  }, [])

  // Pick up files passed from another tool or from the phone's share menu.
  useEffect(() => {
    const h = takeHandOff()
    if (h.length) take(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pasteButton = typeof navigator !== 'undefined' && !!(navigator.clipboard as any)?.read
  const pasteFromClipboard = async () => {
    try {
      const items = await (navigator.clipboard as any).read()
      const files: File[] = []
      for (const it of items) for (const type of it.types) if (type.startsWith('image/') || type === 'application/pdf') {
        const blob = await it.getType(type)
        files.push(new File([blob], `pasted.${type.split('/')[1].replace('jpeg', 'jpg')}`, { type }))
      }
      files.length ? take(files) : setWarn('There’s no picture or PDF on the clipboard. Copy one first, then press Paste.')
    } catch { setWarn('Pasting isn’t allowed here. Press Ctrl+V (⌘V on Mac) instead.') }
  }

  return (
    <>
      <DropOverlay show={dragging} multiple={multiple} />
      <div
        className={`drop ${dragging ? 'over' : ''}`}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        aria-busy={busy}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
      >
        <Upload size={34} color="var(--brand)" />
        <h3>{label ?? (multiple ? t('drop.title') : t('drop.titleOne'))}</h3>
        <p>{hint ?? t('drop.private')}</p>
        <div className="row" onClick={e => e.stopPropagation()}>
          <button className="btn btn-primary btn-lg" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? 'Opening…' : multiple ? t('drop.choose') : t('drop.chooseOne')}
          </button>
          {camera && (
            <button className="btn btn-outline btn-lg" onClick={() => cam.current?.click()}>
              <Camera size={18} /> {t('drop.camera')}
            </button>
          )}
          {pasteButton && /image|pdf|\*/.test(accept) && (
            <button className="btn btn-outline btn-lg hide-touch" onClick={pasteFromClipboard} title="Paste a copied picture or PDF (Ctrl+V)">
              <ClipboardPaste size={18} /> Paste
            </button>
          )}
        </div>
        <p className="drop-tip hide-touch">Tip: you can drop files anywhere on this page, or paste with Ctrl+V.</p>
        {warn && <p className="note warn" style={{ marginTop: 12 }} role="alert" onClick={e => e.stopPropagation()}>{warn}</p>}
        {/* The picker opens with the tool's file types highlighted, but nothing is greyed out: phones often
            label files wrongly, so the real check happens after picking (see lib/sniff). */}
        <input ref={input} type="file" hidden accept={pickerAccept(accept)} multiple={multiple} onChange={e => { take(e.target.files); e.target.value = '' }} />
        {camera && <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={e => { take(e.target.files); e.target.value = '' }} />}
      </div>
    </>
  )
}

/**
 * What the system file picker is told to show. Images keep "image/*" so phones open the gallery;
 * for everything else we add the usual name endings, because some Android file managers grey out
 * files whose type they don't know.
 */
export function pickerAccept(accept: string): string | undefined {
  if (!accept || accept === '*' || accept === '*/*') return undefined
  const parts = new Set(accept.split(',').map(s => s.trim()).filter(Boolean))
  if (parts.has('image/*')) for (const e of ['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.heic', '.heif', '.gif', '.bmp', '.tif', '.tiff', '.avif']) parts.add(e)
  if ([...parts].some(p => p.includes('pdf'))) { parts.add('.pdf'); parts.add('application/pdf') }
  return [...parts].join(',')
}

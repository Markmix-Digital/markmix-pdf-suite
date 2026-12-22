import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUp, ArrowDown, X, FileText, Image as ImageIcon, Plus, GripVertical } from 'lucide-react'
import { formatBytes } from '../lib/files'
import { acceptFiles, currentPicker, dropBoxesOnScreen, DropOverlay, pickerAccept, usePageDrop, watchDropBoxes } from './FileDrop'

/**
 * The picked files. For tools that take several files: "Add more files", drop more anywhere on
 * the page, and (where order matters) drag a file to move it.
 */
export function FileList({ files, onChange, reorder }: { files: File[]; onChange: (f: File[]) => void; reorder?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [warn, setWarn] = useState('')
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragTo, setDragTo] = useState<number | null>(null)
  // Tools that show their own drop box next to the list already have a way to add files.
  const otherBox = useSyncExternalStore(watchDropBoxes, dropBoxesOnScreen) > 0
  const canAdd = currentPicker.multiple && !otherBox
  const accept = currentPicker.accept

  const add = useCallback(async (list: File[]) => {
    const { ok, skipped } = await acceptFiles(list, accept)
    setWarn(skipped.length ? `${skipped.length} file${skipped.length === 1 ? '' : 's'} skipped: not a type this tool can open.` : '')
    if (ok.length) onChange([...files, ...ok])
  }, [accept, files, onChange])
  const dragging = usePageDrop(canAdd && dragFrom === null, add)

  const move = (i: number, j: number) => {
    if (j < 0 || j >= files.length || i === j) return
    const n = [...files]
    const [f] = n.splice(i, 1)
    n.splice(j, 0, f)
    onChange(n)
  }

  return (
    <div className="file-list">
      <DropOverlay show={dragging} multiple />
      {files.map((f, i) => (
        <div
          className={`file-item${dragTo === i && dragFrom !== null && dragFrom !== i ? ' drop-target' : ''}${dragFrom === i ? ' dragging' : ''}`}
          key={`${f.name}-${i}-${f.size}`}
          draggable={reorder}
          onDragStart={reorder ? e => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) } : undefined}
          onDragOver={reorder ? e => { if (dragFrom !== null) { e.preventDefault(); setDragTo(i) } } : undefined}
          onDrop={reorder ? e => { if (dragFrom !== null) { e.preventDefault(); e.stopPropagation(); move(dragFrom, i) } setDragFrom(null); setDragTo(null) } : undefined}
          onDragEnd={reorder ? () => { setDragFrom(null); setDragTo(null) } : undefined}
        >
          {reorder && <GripVertical size={16} className="grip hide-touch" aria-hidden="true" />}
          {f.type.startsWith('image/') ? <ImageIcon size={18} color="var(--brand)" /> : <FileText size={18} color="var(--brand)" />}
          {reorder && <span className="size">{i + 1}.</span>}
          <span className="name" title={f.name}>{f.name}</span>
          <span className="size">{formatBytes(f.size)}</span>
          {reorder && <>
            <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Move ${f.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp size={15} /></button>
            <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Move ${f.name} down`} disabled={i === files.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={15} /></button>
          </>}
          <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, k) => k !== i))}><X size={15} /></button>
        </div>
      ))}
      {canAdd && (
        <div className="row file-add">
          <button className="btn btn-outline" onClick={() => input.current?.click()}><Plus size={17} /> Add more files</button>
          {files.length > 1 && <span className="status">{files.length} files · {formatBytes(files.reduce((a, f) => a + f.size, 0))}</span>}
          <input ref={input} type="file" hidden multiple accept={pickerAccept(accept)} onChange={e => { e.target.files && add(Array.from(e.target.files)); e.target.value = '' }} />
        </div>
      )}
      {warn && <p className="note warn" role="alert">{warn}</p>}
    </div>
  )
}

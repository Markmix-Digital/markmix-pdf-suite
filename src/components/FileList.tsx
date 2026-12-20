import { ArrowUp, ArrowDown, X, FileText } from 'lucide-react'
import { formatBytes } from '../lib/files'

export function FileList({ files, onChange, reorder }: { files: File[]; onChange: (f: File[]) => void; reorder?: boolean }) {
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= files.length) return
    const n = [...files]
    ;[n[i], n[j]] = [n[j], n[i]]
    onChange(n)
  }
  return (
    <div className="file-list">
      {files.map((f, i) => (
        <div className="file-item" key={`${f.name}-${i}-${f.size}`}>
          <FileText size={18} color="var(--brand)" />
          {reorder && <span className="size">{i + 1}.</span>}
          <span className="name">{f.name}</span>
          <span className="size">{formatBytes(f.size)}</span>
          {reorder && <>
            <button className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
            <button className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
          </>}
          <button className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Remove" onClick={() => onChange(files.filter((_, k) => k !== i))}><X size={15} /></button>
        </div>
      ))}
    </div>
  )
}

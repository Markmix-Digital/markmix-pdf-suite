import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { handOff } from '../lib/handoff'
import { tools, ToolIcon } from '../tools/registry'
import { formatBytes } from '../lib/files'

const pdfTools = ['compress-pdf', 'merge-pdf', 'split-pdf', 'organize-pdf', 'sign-pdf', 'pdf-to-jpg', 'pdf-to-word', 'protect-pdf', 'unlock-pdf', 'page-numbers', 'watermark-pdf', 'ocr-pdf', 'edit-pdf', 'grayscale-pdf', 'booklet-print-layout']
const imgTools = ['jpg-to-pdf', 'image-enhancer', 'background-remover', 'passport-id-photo', 'image-converter', 'document-scanner', 'ocr-pdf', 'handwriting-to-text']
const officeTools: Record<string, string> = { docx: 'word-to-pdf', xlsx: 'excel-to-pdf', pptx: 'powerpoint-to-pdf' }

export default function Share() {
  const nav = useNavigate()
  const [files, setFiles] = useState<File[] | null>(null)
  useEffect(() => {
    (async () => {
      const out: File[] = []
      try {
        const cache = await caches.open('mx-share')
        for (const req of await cache.keys()) {
          const res = await cache.match(req)
          if (!res) continue
          const blob = await res.blob()
          out.push(new File([blob], decodeURIComponent(res.headers.get('X-Name') || 'file'), { type: blob.type }))
          await cache.delete(req)
        }
      } catch { /* no shared files */ }
      setFiles(out)
    })()
  }, [])

  if (!files) return <div className="container prose">Opening shared files…</div>
  if (!files.length) return <div className="container prose"><h1>Nothing was shared</h1><p>Share a PDF or photo to Markmix PDF Suite from another app, and it will appear here.</p></div>

  const first = files[0]
  const ext = first.name.split('.').pop()?.toLowerCase() ?? ''
  const slugs = first.type === 'application/pdf' || ext === 'pdf' ? pdfTools : first.type.startsWith('image/') ? imgTools : officeTools[ext] ? [officeTools[ext]] : []
  const choices = slugs.map(s => tools.find(t => t.slug === s)!).filter(Boolean)

  return (
    <div className="container prose">
      <h1>What do you want to do?</h1>
      <div className="file-list">{files.map((f, i) => <div className="file-item" key={i}><span className="name">{f.name}</span><span className="size">{formatBytes(f.size)}</span></div>)}</div>
      <div className="tools" style={{ marginTop: 20 }}>
        {choices.map(t => (
          <button key={t.slug} className="tool-card" style={{ ['--tc' as any]: `var(--c-${t.category})`, textAlign: 'left', cursor: 'pointer' }}
            onClick={() => { handOff(files.map(f => ({ name: f.name, blob: f }))); nav(`/${t.slug}`) }}>
            <div className="tool-ic"><ToolIcon name={t.icon} /></div>
            <div><h3>{t.name}</h3><p>{t.short}</p></div>
          </button>
        ))}
      </div>
    </div>
  )
}

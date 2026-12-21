import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, formatBytes, isPdf, readBytes, type OutFile } from '../../lib/files'
import { shrinkImage } from '../../lib/codec'
import { compressPdf } from '../../lib/compressPdf'
import { compressMedia, isAudio, isVideo } from '../../lib/media'
import { useWarmQpdf } from '../../lib/qpdf'
import { HQ } from '../../lib/platform'

type Quality = 'best' | 'smaller'
const QUALITY: Record<Quality, { label: string; hint: string }> = {
  best: { label: 'Best quality', hint: 'Looks and sounds the same as the original' },
  smaller: { label: 'Smaller', hint: 'Very good quality, noticeably smaller' }
}

const ext = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
const IMAGE = /^(jpe?g|png|webp|bmp|tiff?|avif)$/
const OFFICE = /^(docx|xlsx|pptx|odt|ods|odp|docm|xlsm|pptm|epub)$/
const imageType = (f: File) => f.type || ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp' } as Record<string, string>)[ext(f.name)] || 'image/*'

type Row = { name: string; before: number; after: number; how: string }

/** Office files (and EPUB) are ZIP folders: shrink the pictures inside and pack them tighter. */
async function shrinkOffice(file: File, q: Quality): Promise<Blob | null> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const media = Object.values(zip.files).filter(f => !f.dir && /\.(jpe?g|png)$/i.test(f.name))
  await Promise.all(media.map(async f => {
    const bytes = await f.async('uint8array')
    if (bytes.length < 20_000) return
    const type = /png$/i.test(f.name) ? 'image/png' : 'image/jpeg'
    // Keep the same format and size inside the document, so nothing moves or changes.
    const r = await shrinkImage(bytes, type, { quality: q === 'best' ? 0.85 : 0.72, format: 'keep' }).catch(() => null)
    if (r && r.type === type) zip.file(f.name, new Uint8Array(r.bytes))
  }))
  // ODF and EPUB need their "mimetype" file first and uncompressed.
  if (zip.files.mimetype) zip.file('mimetype', await zip.files.mimetype.async('uint8array'), { compression: 'STORE' })
  const out = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 }, mimeType: file.type || 'application/octet-stream' })
  return out.size < file.size ? out : null
}

async function zipThese(files: File[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  for (const f of files) {
    let n = f.name, i = 2
    while (used.has(n)) n = `${baseName(f.name)} (${i++})${f.name.slice(baseName(f.name).length)}`
    used.add(n)
    zip.file(n, f)
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 } })
}

export default function CompressFiles() {
  useWarmQpdf()
  const [files, setFiles] = useState<File[]>([])
  const [quality, setQuality] = useState<Quality>('best')
  const [packOthers, setPackOthers] = useState(true)
  const [rows, setRows] = useState<Row[]>([])
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    const table: Row[] = []
    const others: File[] = []
    for (let i = 0; i < files.length; i++) {
      const f = files[i], e = ext(f.name)
      const step = (v: number, l?: string) => p((i + Math.max(0, Math.min(1, v))) / files.length, l ?? `Compressing ${f.name}…`)
      step(0)
      let blob: Blob | null = null, name = f.name, how = ''
      try {
        if (isPdf(f)) {
          const b = await compressPdf(await readBytes(f), quality === 'best' ? 'recommended' : 'strong', step)
          if (b.length < f.size) { blob = new Blob([b as BlobPart], { type: 'application/pdf' }); how = 'PDF' }
        } else if (IMAGE.test(e) || (f.type.startsWith('image/') && !/gif|svg|heic|heif/.test(f.type))) {
          const r = await shrinkImage(await readBytes(f), imageType(f), { quality: quality === 'best' ? 0.85 : 0.72, format: 'keep' })
          if (r) {
            blob = new Blob([r.bytes], { type: r.type })
            const newExt = r.type === 'image/png' ? 'png' : r.type === 'image/webp' ? 'webp' : 'jpg'
            if (!/^(jpe?g|png|webp)$/.test(e)) name = `${baseName(f.name)}.${newExt}`
            how = r.type === 'image/png' ? 'Image (lossless)' : 'Image'
          }
        } else if (OFFICE.test(e)) {
          blob = await shrinkOffice(f, quality); how = 'Document'
        } else if (isVideo(f) || isAudio(f)) {
          const r = await compressMedia(f, quality, (v, l) => step(v, l))
          if (r) { blob = r.blob; name = `${baseName(f.name)}${r.ext}`; how = isVideo(f) ? 'Video' : 'Audio' }
        } else if (packOthers) {
          others.push(f)
          continue
        } else {
          const z = await zipThese([f])
          if (z.size < f.size) { blob = z; name = `${f.name}.zip`; how = 'ZIP' }
        }
      } catch (err: any) {
        table.push({ name: f.name, before: f.size, after: f.size, how: `Not changed: ${err?.message || 'could not be read'}` })
        continue
      }
      if (blob && blob.size < f.size) {
        const outName = name === f.name ? `${baseName(f.name)}-compressed${f.name.slice(baseName(f.name).length)}` : name.replace(/(\.[a-z0-9]+)$/i, '-compressed$1')
        out.push({ name: outName, blob })
        table.push({ name: f.name, before: f.size, after: blob.size, how })
      } else {
        table.push({ name: f.name, before: f.size, after: f.size, how: 'Already as small as it can be without losing quality' })
      }
    }
    if (others.length) {
      p(0.97, 'Packing other files…')
      const z = await zipThese(others)
      const before = others.reduce((a, f) => a + f.size, 0)
      if (z.size < before) {
        out.push({ name: others.length === 1 ? `${others[0].name}.zip` : 'compressed-files.zip', blob: z })
        table.push({ name: others.length === 1 ? others[0].name : `${others.length} other files (packed into one ZIP)`, before, after: z.size, how: 'ZIP (lossless)' })
      } else {
        for (const f of others) table.push({ name: f.name, before: f.size, after: f.size, how: 'Already as small as it can be without losing quality' })
      }
    }
    setRows(table)
    const before = table.reduce((a, r) => a + r.before, 0), after = table.reduce((a, r) => a + r.after, 0)
    if (!out.length) throw new Error('These files are already as small as they can be without losing quality.')
    job.setNote(`Total: ${formatBytes(before)} → ${formatBytes(after)} (${Math.round(((before - after) / before) * 100)}% smaller).`)
    return out
  })

  const reset = () => { job.reset(); setFiles([]); setRows([]) }
  if (job.results.length) return (
    <div className="stack">
      <Result files={job.results} note={job.note} onReset={reset} />
      <div className="panel">
        <table className="size-table">
          <thead><tr><th>File</th><th>Before</th><th>After</th><th></th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}>
              <td>{r.name}<div className="status">{r.how}</div></td>
              <td>{formatBytes(r.before)}</td>
              <td>{formatBytes(r.after)}</td>
              <td><strong>{r.after < r.before ? `−${Math.round(((r.before - r.after) / r.before) * 100)}%` : '–'}</strong></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
  if (!files.length) return (
    <div className="stack">
      <FileDrop accept="*" multiple onFiles={setFiles} />
      <div className="note">Photos, PDFs, Word/Excel/PowerPoint, videos, music and any other file. Quality stays the same: PNG and music files are compressed losslessly, photos and videos are re-encoded so they look the same.</div>
    </div>
  )
  const hasVideo = files.some(isVideo)
  const bigVideo = files.some(f => isVideo(f) && f.size > (HQ ? 1500 : 400) * 1024 * 1024)
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="grid-2">
          {(Object.keys(QUALITY) as Quality[]).map(q => (
            <label key={q} className="file-item" style={{ cursor: 'pointer', outline: quality === q ? '2px solid var(--brand)' : undefined }}>
              <input type="radio" name="q" checked={quality === q} onChange={() => setQuality(q)} style={{ accentColor: 'var(--brand)' }} />
              <span><strong>{QUALITY[q].label}</strong><br /><span className="status">{QUALITY[q].hint}</span></span>
            </label>
          ))}
        </div>
        <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={packOthers} onChange={e => setPackOthers(e.target.checked)} style={{ accentColor: 'var(--brand)' }} />
          <span className="status">Pack text, code and other files together into one ZIP</span>
        </label>
        {hasVideo && <div className="note">{HQ ? 'Videos are compressed on this computer; long videos take a few minutes.' : 'Videos are compressed on your device; long videos can take several minutes. The video engine (about 31 MB) downloads the first time. For big videos, the Windows, Mac, Linux or Android app is much faster.'}</div>}
        {bigVideo && <div className="note err">This video is very large and may be too big to compress here. Try a shorter clip{HQ ? '' : ', or use the app'}.</div>}
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Compress {files.length > 1 ? `${files.length} files` : 'file'}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

export type OutFile = { name: string; blob: Blob }

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export async function readBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer())
}

export function baseName(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

export function pdfBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** In the apps: a "Save as" window, then the file is written where the person chose. */
async function saveInApp(blob: Blob, name: string): Promise<boolean> {
  const t = (window as any).__TAURI__
  if (!t?.dialog?.save || !t?.fs?.writeFile) return false
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
  const path = await t.dialog.save({ defaultPath: name, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] })
  if (!path) return true // cancelled
  await t.fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()))
  return true
}

export function downloadBlob(blob: Blob, name: string) {
  if ((window as any).__TAURI__) {
    saveInApp(blob, name).then(done => { if (!done) browserDownload(blob, name) }).catch(e => { console.warn('save failed', e); browserDownload(blob, name) })
    return
  }
  browserDownload(blob, name)
}

function browserDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function zipFiles(files: OutFile[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  for (const f of files) {
    let n = f.name
    let i = 2
    while (used.has(n)) n = `${baseName(f.name)} (${i++})${f.name.slice(baseName(f.name).length)}`
    used.add(n)
    zip.file(n, f.blob)
  }
  return zip.generateAsync({ type: 'blob' })
}

/** Parse "1-3, 5, 8-" style page ranges (1-based) into 0-based indexes. */
export function parseRanges(input: string, total: number): number[][] {
  const groups: number[][] = []
  for (const part of input.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/)
    let a: number, b: number
    if (m) {
      a = m[1] ? parseInt(m[1], 10) : 1
      b = m[2] ? parseInt(m[2], 10) : total
    } else if (/^\d+$/.test(part)) {
      a = b = parseInt(part, 10)
    } else {
      throw new Error(`"${part}" is not a valid page range`)
    }
    if (a < 1 || b > total || a > b) throw new Error(`Range "${part}" is outside 1–${total}`)
    const g: number[] = []
    for (let p = a; p <= b; p++) g.push(p - 1)
    groups.push(g)
  }
  if (!groups.length) throw new Error('Enter at least one page or range')
  return groups
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', quality = 0.9): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Could not create image'))), type, quality))
}

export function loadImage(src: string | Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image()
    const url = typeof src === 'string' ? src : URL.createObjectURL(src)
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Could not open this image'))
    img.src = url
  })
}

export function isPdf(f: File | Blob & { name?: string }) {
  return f.type === 'application/pdf' || (f as File).name?.toLowerCase().endsWith('.pdf')
}

// Works out what a file really is from its first bytes, like the operating system does.
// Phones and apps often hand over files with no type ("") or the wrong one ("image/jpg",
// "application/octet-stream"), odd endings (.JPG, .jfif, .jpe) or no extension at all
// (Android gallery, WhatsApp, Google Drive). We fix the type and the name before a tool sees the
// file, so every tool accepts and opens it correctly.

type Kind = { type: string; ext: string }

const EXT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', pjpeg: 'image/jpeg', pjp: 'image/jpeg',
  png: 'image/png', apng: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', dib: 'image/bmp',
  tif: 'image/tiff', tiff: 'image/tiff', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', svg: 'image/svg+xml', ico: 'image/x-icon',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', html: 'text/html', htm: 'text/html',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo', '3gp': 'video/3gpp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/opus', amr: 'audio/amr', aiff: 'audio/aiff', aif: 'audio/aiff',
  zip: 'application/zip', epub: 'application/epub+zip'
}
/** The name ending we give each detected type, when a file has none. */
const TYPE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/tiff': 'tif',
  'image/avif': 'avif', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/flac': 'flac', 'audio/ogg': 'ogg', 'video/webm': 'webm', 'application/zip': 'zip', 'image/svg+xml': 'svg'
}
/** Types browsers or apps report that mean the same thing as ours. */
const ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg', 'image/x-citrix-jpeg': 'image/jpeg', 'image/x-png': 'image/png',
  'image/heic-sequence': 'image/heic', 'image/heif-sequence': 'image/heif', 'application/x-pdf': 'application/pdf',
  'image/x-ms-bmp': 'image/bmp', 'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/mp3': 'audio/mpeg', 'audio/x-m4a': 'audio/mp4', 'audio/x-flac': 'audio/flac'
}

export const extOf = (name: string) => (name.match(/\.([a-z0-9]{1,6})$/i)?.[1] ?? '').toLowerCase()

/** Look at the first bytes. */
function fromBytes(b: Uint8Array, name: string, tail = ''): Kind | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x)
  const str = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n))
  if (at(0, 0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' }
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { type: 'image/png', ext: 'png' }
  if (str(0, 4) === 'GIF8') return { type: 'image/gif', ext: 'gif' }
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return { type: 'image/webp', ext: 'webp' }
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WAVE') return { type: 'audio/wav', ext: 'wav' }
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'AVI ') return { type: 'video/x-msvideo', ext: 'avi' }
  if (str(0, 2) === 'BM') return { type: 'image/bmp', ext: 'bmp' }
  if (at(0, 0x49, 0x49, 0x2a, 0x00) || at(0, 0x4d, 0x4d, 0x00, 0x2a)) return { type: 'image/tiff', ext: 'tif' }
  // %PDF can come after some junk bytes in real-world files
  const head = str(0, Math.min(1024, b.length))
  if (head.includes('%PDF-')) return { type: 'application/pdf', ext: 'pdf' }
  if (str(4, 4) === 'ftyp') {
    const brand = str(8, 4)
    if (/^(heic|heix|hevc|hevx|heim|heis)$/.test(brand)) return { type: 'image/heic', ext: 'heic' }
    if (/^(mif1|msf1)$/.test(brand)) return { type: 'image/heif', ext: 'heif' }
    if (/^(avif|avis)$/.test(brand)) return { type: 'image/avif', ext: 'avif' }
    if (/^qt/.test(brand)) return { type: 'video/quicktime', ext: 'mov' }
    if (/^M4A/.test(brand)) return { type: 'audio/mp4', ext: 'm4a' }
    if (/^3g/.test(brand)) return { type: 'video/3gpp', ext: '3gp' }
    return { type: 'video/mp4', ext: 'mp4' }
  }
  if (str(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && !at(0, 0xff, 0xd8))) return { type: 'audio/mpeg', ext: 'mp3' }
  if (str(0, 4) === 'fLaC') return { type: 'audio/flac', ext: 'flac' }
  if (str(0, 4) === 'OggS') return { type: 'audio/ogg', ext: 'ogg' }
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return { type: 'video/webm', ext: 'webm' }
  if (/^\s*<(\?xml[^>]*>\s*)?<svg/i.test(head) || /^\s*<svg/i.test(head)) return { type: 'image/svg+xml', ext: 'svg' }
  if (str(0, 4) === 'PK\x03\x04') {
    // Office files and EPUB are ZIPs: the name tells which; inside, the first entry often does too.
    const e = extOf(name)
    if (EXT_TYPES[e]) return { type: EXT_TYPES[e], ext: e }
    // The file list at the end of a ZIP names every part: word/, xl/ or ppt/.
    const names = head + tail
    if (names.includes('word/document')) return { type: EXT_TYPES.docx, ext: 'docx' }
    if (names.includes('xl/workbook')) return { type: EXT_TYPES.xlsx, ext: 'xlsx' }
    if (names.includes('ppt/presentation')) return { type: EXT_TYPES.pptx, ext: 'pptx' }
    if (head.includes('mimetypeapplication/epub')) return { type: EXT_TYPES.epub, ext: 'epub' }
    if (head.includes('mimetypeapplication/vnd.oasis.opendocument.text')) return { type: EXT_TYPES.odt, ext: 'odt' }
    return { type: 'application/zip', ext: 'zip' }
  }
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0)) { // old Office (.doc .xls .ppt)
    const e = extOf(name)
    return EXT_TYPES[e] ? { type: EXT_TYPES[e], ext: e } : { type: 'application/msword', ext: 'doc' }
  }
  return null
}

/**
 * The same file with a correct type and name ending. Reads only the first 1 KB (and, for
 * unnamed ZIP-based files, the last 64 KB), so it's instant even for big videos. Files we can't identify are returned unchanged.
 */
export async function normalizeFile(f: File): Promise<File> {
  const e = extOf(f.name)
  const reported = ALIASES[f.type] ?? f.type
  let kind: Kind | null = null
  try {
    const head = new Uint8Array(await f.slice(0, 1024).arrayBuffer())
    // For ZIP-based files with no usable name, also read the ZIP's file list at the end.
    let tail = ''
    if (head[0] === 0x50 && head[1] === 0x4b && !EXT_TYPES[e]) tail = String.fromCharCode(...new Uint8Array(await f.slice(Math.max(0, f.size - 65536)).arrayBuffer()))
    kind = fromBytes(head, f.name, tail)
  } catch { /* unreadable: keep as is */ }
  // Plain text has no magic bytes: trust the name.
  if (!kind && EXT_TYPES[e]) kind = { type: EXT_TYPES[e], ext: e }
  if (!kind) {
    if (reported === f.type) return f
    return new File([f], f.name, { type: reported, lastModified: f.lastModified })
  }
  // Keep the person's own name ending when it fits the real type (.jpeg stays .jpeg).
  const extFits = e && EXT_TYPES[e] === kind.type
  const name = extFits ? f.name : `${f.name.replace(/\.[a-z0-9]{1,6}$/i, '') || 'file'}.${TYPE_EXT[kind.type] ?? kind.ext}`
  if (name === f.name && kind.type === f.type) return f
  return new File([f], name, { type: kind.type, lastModified: f.lastModified })
}

/** Does this (already normalized) file fit an accept list like "image/*,.heic,application/pdf"? */
export function fitsAccept(f: File, accept: string) {
  if (!accept || accept === '*' || accept === '*/*') return true
  const name = f.name.toLowerCase()
  const type = (ALIASES[f.type] ?? f.type).toLowerCase()
  return accept.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).some(a => {
    if (a.startsWith('.')) return name.endsWith(a) || EXT_TYPES[a.slice(1)] === type
    if (a.endsWith('/*')) return type.startsWith(a.slice(0, -1))
    return type === (ALIASES[a] ?? a)
  })
}

/** A short, plain description of an accept list, for messages ("PDF", "images"). */
export function describeAccept(accept: string) {
  const parts = new Set<string>()
  for (const a of accept.split(',').map(s => s.trim().toLowerCase())) {
    if (a === 'image/*') parts.add('images (JPG, PNG, HEIC, WebP…)')
    else if (a.includes('pdf')) parts.add('PDF')
    else if (/word|\.docx?$|\.odt$|\.rtf$/.test(a)) parts.add('Word')
    else if (/sheet|excel|\.xlsx?$|\.ods$|\.csv$/.test(a)) parts.add('Excel')
    else if (/presentation|powerpoint|\.pptx?$|\.odp$/.test(a)) parts.add('PowerPoint')
    else if (a === '.txt' || a === '.md' || a === '.markdown') parts.add('text')
    else if (a === '.html' || a === '.htm') parts.add('HTML')
  }
  return [...parts].join(', ') || 'this tool’s files'
}

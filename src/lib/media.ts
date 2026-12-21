// Video and audio compression with FFmpeg (GPL, compiled to WebAssembly).
// Web: the single-thread engine from /engines/ffmpeg (about 31 MB, downloaded the first time it's used).
// Apps: the multi-threaded engine is built in (/engines/ffmpeg-mt), several times faster.
import { HQ, oneTime } from './platform'

export type MediaQuality = 'best' | 'smaller'
type Progress = (v: number, label: string) => void

let loading: Promise<any> | null = null
/** Which video engine loaded ('multi-thread' or 'single-thread'), for the self-test. */
export let ffmpegEngine = ''
async function getFfmpeg(onProgress?: Progress) {
  loading ??= (async () => {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg')
    const ff = new FFmpeg()
    onProgress?.(0.02, `Loading the video engine${oneTime('31 MB')}…`)
    const base = HQ && typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated ? '/engines/ffmpeg-mt' : '/engines/ffmpeg'
    const url = (f: string) => `${location.origin}${base}/${f}`
    await ff.load({
      coreURL: url('ffmpeg-core.js'),
      wasmURL: url('ffmpeg-core.wasm'),
      ...(base.endsWith('-mt') ? { workerURL: url('ffmpeg-core.worker.js') } : {})
    })
    ffmpegEngine = base.endsWith('-mt') ? 'multi-thread' : 'single-thread'
    console.info(`[engine] ffmpeg ${base.endsWith('-mt') ? 'multi-thread' : 'single-thread'} ok`)
    return ff
  })().catch(e => { loading = null; throw e })
  return loading
}

export const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|mkv|avi|webm|3gp|wmv|flv|mpe?g)$/i.test(f.name)
export const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|wma|aiff?|amr)$/i.test(f.name)

/** Long side limit when "smaller" is chosen; "best" keeps the original resolution. */
const fit = (px: number) => `scale=w='if(gte(iw,ih),min(${px},iw),-2)':h='if(gte(iw,ih),-2,min(${px},ih))'`

function plan(f: File, q: MediaQuality): { args: string[]; out: string; type: string } {
  const ext = (f.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
  if (isVideo(f)) {
    const crf = q === 'best' ? '23' : '28'
    return {
      out: 'out.mp4', type: 'video/mp4',
      args: ['-c:v', 'libx264', '-crf', crf, '-preset', HQ ? 'fast' : 'veryfast', '-pix_fmt', 'yuv420p',
        ...(q === 'smaller' ? ['-vf', fit(1280)] : []),
        '-c:a', 'aac', '-b:a', q === 'best' ? '160k' : '112k', '-movflags', '+faststart', '-map_metadata', '-1']
    }
  }
  // Lossless sources (WAV, AIFF, FLAC) become FLAC: smaller with not one sample changed.
  if (/^(wav|aif|aiff|flac)$/.test(ext)) return { out: 'out.flac', type: 'audio/flac', args: ['-c:a', 'flac', '-compression_level', '12', '-map_metadata', '0'] }
  if (ext === 'ogg' || ext === 'oga') return { out: 'out.ogg', type: 'audio/ogg', args: ['-vn', '-c:a', 'libvorbis', '-q:a', q === 'best' ? '5' : '3'] }
  if (ext === 'opus') return { out: 'out.opus', type: 'audio/opus', args: ['-vn', '-c:a', 'libopus', '-b:a', q === 'best' ? '128k' : '80k'] }
  if (ext === 'm4a' || ext === 'aac') return { out: 'out.m4a', type: 'audio/mp4', args: ['-vn', '-c:a', 'aac', '-b:a', q === 'best' ? '160k' : '112k'] }
  // MP3 and everything else: high-quality variable bitrate MP3 (LAME V2 is close to transparent).
  return { out: 'out.mp3', type: 'audio/mpeg', args: ['-vn', '-c:a', 'libmp3lame', '-q:a', q === 'best' ? '2' : '5'] }
}

/** Compress a video or audio file. Resolves to null when the result isn't smaller. */
export async function compressMedia(file: File, q: MediaQuality, onProgress: Progress): Promise<{ blob: Blob; ext: string } | null> {
  const ff = await getFfmpeg(onProgress)
  const { args, out, type } = plan(file, q)
  const input = 'in' + (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '')
  const onProg = ({ progress }: { progress: number }) => onProgress(0.05 + Math.max(0, Math.min(1, progress)) * 0.9, `Compressing ${file.name}… ${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`)
  ff.on('progress', onProg)
  try {
    await ff.writeFile(input, new Uint8Array(await file.arrayBuffer()))
    const code = await ff.exec(['-i', input, ...args, '-y', out])
    if (code !== 0) throw new Error(`${file.name} could not be compressed (this format may not be supported)`)
    const data = await ff.readFile(out) as Uint8Array
    await ff.deleteFile(input).catch(() => {}); await ff.deleteFile(out).catch(() => {})
    if (data.length >= file.size) return null
    return { blob: new Blob([data as BlobPart], { type }), ext: out.slice(out.lastIndexOf('.')) }
  } finally {
    ff.off('progress', onProg)
  }
}

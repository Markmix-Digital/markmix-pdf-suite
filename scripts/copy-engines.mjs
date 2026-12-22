// Copies the OCR engine (and every OCR language) and the image AI model into public/engines so they are served from
// our own site (no third-party CDN needed). Runs automatically before dev and build.
import { cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = p => join(root, 'node_modules', p)
const out = p => join(root, 'public', 'engines', p)

const copies = [
  ['tesseract.js/dist/worker.min.js', 'ocr/worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'ocr/core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'ocr/core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ...['eng', 'fra', 'spa', 'por', 'deu', 'ita', 'nld', 'ara', 'hin', 'chi_sim', 'swa', 'yor'].map(l => [`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `ocr/lang/${l}.traineddata.gz`]),
  ['@upscalerjs/esrgan-slim/models/x2', 'esrgan-slim/x2'],
  ['@upscalerjs/esrgan-slim/models/x4', 'esrgan-slim/x4']
]
// Video engine (single-thread) for the website and the apps.
copies.push(['@ffmpeg/core/dist/esm/ffmpeg-core.js', 'ffmpeg/ffmpeg-core.js'], ['@ffmpeg/core/dist/esm/ffmpeg-core.wasm', 'ffmpeg/ffmpeg-core.wasm'])

// The apps also carry the high-quality engines: multi-threaded FFmpeg, Ghostscript, LibreOffice,
// the best English OCR model and a larger image upscaler.
if (process.env.VITE_DESKTOP === '1') {
  for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm', 'ffmpeg-core.worker.js']) copies.push([`@ffmpeg/core-mt/dist/esm/${f}`, `ffmpeg-mt/${f}`])
  for (const f of ['gs.mjs', 'gs.js', 'gs.wasm', 'browser.js']) copies.push([`@jspawn/ghostscript-wasm/${f}`, `gs/${f}`])
  copies.push(['@tesseract.js-data/eng/4.0.0/eng.traineddata.gz', 'ocr/lang-best/eng.traineddata.gz'])
  copies.push(['@upscalerjs/esrgan-medium/models/x2', 'esrgan-medium/x2'], ['@upscalerjs/esrgan-medium/models/x4', 'esrgan-medium/x4'])
  const lo = '@matbee/libreoffice-converter'
  for (const f of ['soffice.js', 'soffice.wasm', 'soffice.data', 'soffice.data.js.metadata', 'soffice.worker.js']) copies.push([`${lo}/wasm/${f}`, `libreoffice/${f}`])
  copies.push([`${lo}/dist/browser.worker.global.js`, 'libreoffice/browser.worker.global.js'])
}

// The desktop app also carries the ONNX engine used by the on-device AI models.
if (process.env.VITE_DESKTOP === '1') {
  const ort = existsSync(nm('@huggingface/transformers/node_modules/onnxruntime-web/dist')) ? '@huggingface/transformers/node_modules/onnxruntime-web/dist' : 'onnxruntime-web/dist'
  for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'])
    copies.push([`${ort}/${f}`, `ort/${f}`])
}

for (const [from, to] of copies) {
  if (!existsSync(nm(from))) { console.warn('missing', from); continue }
  mkdirSync(dirname(out(to)), { recursive: true })
  cpSync(nm(from), out(to), { recursive: true })
}
// LibreOffice: start enough threads up front. With the default 4, saving a document that has
// pictures can wait for a thread that never starts (it freezes). 8 ready threads and at most
// 2 parallel picture jobs fixes that, while keeping start-up and memory use reasonable.
const soffice = out('libreoffice/soffice.js')
if (process.env.VITE_DESKTOP === '1' && existsSync(soffice)) {
  let js = readFileSync(soffice, 'utf8')
  js = js.replace('var pthreadPoolSize=4;', `var pthreadPoolSize=${process.env.LO_THREADS || 8};`)
    .replace('Module.preRun.push(function(){ENV.SAL_LOG="+WARN"})', 'Module.preRun.push(function(){ENV.SAL_LOG="+WARN";ENV.MAX_CONCURRENCY="2"})')
  if (!/pthreadPoolSize=(16|\d+);/.test(js) || !js.includes('MAX_CONCURRENCY')) throw new Error('LibreOffice patch did not apply: check soffice.js after updating the package')
  writeFileSync(soffice, js)
  // The first start on a slower computer can take longer than the library's 2-minute limit.
  const w = out('libreoffice/browser.worker.global.js')
  const wjs = readFileSync(w, 'utf8')
  if (!wjs.includes('"WASM initialization timeout")),12e4') && !wjs.includes('"WASM initialization timeout")),6e5')) throw new Error('LibreOffice timeout patch did not apply')
  writeFileSync(w, wjs.replace('"WASM initialization timeout")),12e4', '"WASM initialization timeout")),6e5'))
}
// Some system browser engines (WebKit on Linux and macOS) run multi-threaded WebAssembly but hide
// the global SharedArrayBuffer name, which the engines check before using threads. Give it back
// at the top of every engine script (each worker has its own globals).
if (process.env.VITE_DESKTOP === '1') {
  const SHIM = "if(typeof SharedArrayBuffer==='undefined'&&typeof WebAssembly==='object'){try{self.SharedArrayBuffer=new WebAssembly.Memory({initial:1,maximum:1,shared:true}).buffer.constructor}catch(e){}}\n"
  for (const f of ['libreoffice/soffice.js', 'libreoffice/soffice.worker.js', 'libreoffice/browser.worker.global.js', 'ffmpeg-mt/ffmpeg-core.js', 'ffmpeg-mt/ffmpeg-core.worker.js',
    'ort/ort-wasm-simd-threaded.jsep.mjs', 'ort/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.asyncify.mjs']) {
    const p = out(f)
    if (!existsSync(p)) continue
    const js = readFileSync(p, 'utf8')
    if (!js.startsWith(SHIM)) writeFileSync(p, SHIM + js)
  }
}
console.log('Engines copied to public/engines')

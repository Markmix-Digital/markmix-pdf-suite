// Copies the OCR engine and the image AI model into public/engines so they are served from
// our own site (no third-party CDN needed). Runs automatically before dev and build.
import { cpSync, mkdirSync, existsSync } from 'node:fs'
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
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'ocr/lang/eng.traineddata.gz'],
  ['@upscalerjs/esrgan-slim/models/x2', 'esrgan-slim/x2'],
  ['@upscalerjs/esrgan-slim/models/x4', 'esrgan-slim/x4']
]
for (const [from, to] of copies) {
  if (!existsSync(nm(from))) { console.warn('missing', from); continue }
  mkdirSync(dirname(out(to)), { recursive: true })
  cpSync(nm(from), out(to), { recursive: true })
}
console.log('Engines copied to public/engines')

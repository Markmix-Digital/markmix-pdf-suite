// Removes the engines and AI models an app doesn't use, so each download carries only what it runs.
//   node scripts/prune-app.mjs <dist folder> desktop   → computers: keep the large, high-quality models
//   node scripts/prune-app.mjs <dist folder> mobile    → Android / iPhone: keep the fast models, drop
//                                                        LibreOffice and the multi-threaded video engine
import { existsSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [dir, mode] = process.argv.slice(2)
if (!dir || !['desktop', 'mobile'].includes(mode)) { console.error('usage: prune-app.mjs <dist> desktop|mobile'); process.exit(1) }

const size = p => !existsSync(p) ? 0 : statSync(p).isDirectory() ? readdirSync(p).reduce((n, f) => n + size(join(p, f)), 0) : statSync(p).size
let freed = 0
const drop = rel => { const p = join(dir, rel); if (existsSync(p)) { freed += size(p); rmSync(p, { recursive: true, force: true }); console.log('  removed', rel) } }

const phone = mode === 'mobile'
drop(phone ? 'models/transformers/Xenova/modnet/onnx/model.onnx' : 'models/transformers/Xenova/modnet/onnx/model_quantized.onnx')
if (phone) {
  drop('engines/libreoffice')
  drop('engines/ffmpeg-mt')
  drop('engines/esrgan-medium')
  drop('engines/ocr/lang-best')
}

// IMG.LY background removal: keep one ISNet model and the chunks it needs.
const res = join(dir, 'models/imgly/resources.json')
if (existsSync(res)) {
  const all = JSON.parse(readFileSync(res, 'utf8'))
  const unwanted = phone ? '/models/isnet_fp16' : '/models/isnet_quint8'
  const keep = Object.fromEntries(Object.entries(all).filter(([k]) => k !== unwanted))
  const used = new Set(Object.values(keep).flatMap(e => e.chunks.map(c => c.name)))
  for (const c of all[unwanted]?.chunks ?? []) if (!used.has(c.name)) drop(join('models/imgly', c.name))
  writeFileSync(res, JSON.stringify(keep))
}
console.log(`Prepared for ${mode}: ${(freed / 1048576).toFixed(0)} MB left out`)

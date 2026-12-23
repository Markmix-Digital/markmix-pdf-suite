// Downloads every AI model the tools use into desktop/models, so the Windows app can carry them
// and work with no internet connection. Run on the build machine (GitHub Actions): `npm run fetch-models`.
//   • Handwriting to Text: Xenova/trocr-small-handwritten (MIT), q8
//   • Background Remover "people" / Passport photo: Xenova/modnet (Apache-2.0), full precision
//   • Background Remover "objects": IMG.LY ISNet (AGPL-3.0), fp16, plus the engine it uses
import { mkdirSync, writeFileSync, existsSync, statSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'desktop', 'models')
const HF = 'https://huggingface.co'

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow' })
      if (!r.ok) throw new Error(`${r.status} ${url}`)
      return new Uint8Array(await r.arrayBuffer())
    } catch (e) {
      if (i >= tries) throw e
      await new Promise(res => setTimeout(res, 1500 * i))
    }
  }
}

async function save(url, file) {
  if (existsSync(file) && statSync(file).size > 0) return
  mkdirSync(dirname(file), { recursive: true })
  const bytes = await get(url)
  writeFileSync(file, bytes)
  console.log(`  ${(bytes.length / 1e6).toFixed(1).padStart(6)} MB  ${file.slice(root.length + 1)}`)
}

/** A Hugging Face model: its small config files plus the chosen ONNX weights. */
async function hfModel(id, onnx) {
  console.log(id)
  const tree = await (await fetch(`${HF}/api/models/${id}/tree/main?recursive=1`)).json()
  const configs = tree.filter(f => f.type === 'file' && !f.path.includes('/') && /\.(json|txt|model)$/.test(f.path)).map(f => f.path)
  for (const f of [...configs, ...onnx]) await save(`${HF}/${id}/resolve/main/${f}`, join(out, 'transformers', id, f))
}

await hfModel('Xenova/trocr-small-handwritten', ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'])
// Full-precision MODNet for the apps (cleaner hair and edges than the web's 8-bit version).
await hfModel('Xenova/modnet', ['onnx/model.onnx', 'onnx/model_quantized.onnx'])
// (phones use the 8-bit one: about 4x faster on a phone's processor; computers keep full precision)

// IMG.LY background removal: the files are split into chunks listed in resources.json.
const imglyVersion = JSON.parse(readFileSync(join(root, 'node_modules/@imgly/background-removal/package.json'), 'utf8')).version
const IMGLY = `https://staticimgly.com/@imgly/background-removal-data/${imglyVersion}/dist/`
console.log(`IMG.LY background removal ${imglyVersion}`)
const resources = JSON.parse(new TextDecoder().decode(await get(`${IMGLY}resources.json`)))
const keep = {}
for (const [key, entry] of Object.entries(resources)) {
  if (key === '/models/isnet') continue // computers use isnet_fp16 (best quality for its size), phones the fast isnet_quint8
  keep[key] = entry
  for (const chunk of entry.chunks) await save(`${IMGLY}${chunk.name}`, join(out, 'imgly', chunk.name))
}
writeFileSync(join(out, 'imgly', 'resources.json'), JSON.stringify(keep))
console.log('All models downloaded to desktop/models')

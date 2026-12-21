// Finishes dist-desktop (the files inside the Windows app): adds the AI models downloaded by
// `npm run fetch-models`, and drops files the desktop app never uses.
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist-desktop')
const models = join(root, 'desktop', 'models')
const strict = process.argv.includes('--require-models') || process.env.REQUIRE_MODELS === '1'

// The AI engine is served from /engines/ort in the app, so the bundler's own copies are unused.
for (const f of readdirSync(join(dist, 'assets'))) {
  if (/^ort-wasm.*\.(wasm|mjs)$/.test(f) || f.endsWith('.map')) rmSync(join(dist, 'assets', f))
}
for (const f of ['sw.js', 'manifest.webmanifest', 'registerSW.js', 'offline-files.json']) rmSync(join(dist, f), { force: true })

if (existsSync(join(models, 'transformers'))) {
  cpSync(join(models, 'transformers'), join(dist, 'models'), { recursive: true })
  cpSync(join(models, 'imgly'), join(dist, 'engines', 'imgly'), { recursive: true })
  console.log('AI models added to the desktop app')
} else if (strict) {
  console.error('desktop/models is missing: run `npm run fetch-models` first')
  process.exit(1)
} else {
  console.warn('No AI models found (desktop/models). The AI tools will not work offline in this build.')
}

let total = 0
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); const s = statSync(p); s.isDirectory() ? walk(p) : (total += s.size) } }
walk(dist)
console.log(`dist-desktop: ${(total / 1e6).toFixed(0)} MB`)

// Proves the desktop build works with NO internet: serves dist-desktop exactly like the app does
// (same security headers), blocks every request that leaves this computer, and runs the tools,
// including all the AI ones. Fails the release if any tool breaks or anything tries to go online.
//   node scripts/test-offline.mjs [--no-ai]
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist-desktop')
const fx = f => join(root, 'tests', 'fixtures', f)
const TYPES_EXTRA = { '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mjs': 'text/javascript' }
const withAI = !process.argv.includes('--no-ai')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.gz': 'application/gzip', '.onnx': 'application/octet-stream', '.bin': 'application/octet-stream' }

const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = join(dist, path)
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html') } catch { file = join(dist, 'index.html') }
  try {
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || TYPES_EXTRA[extname(file)] || 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    })
    res.end(body)
  } catch { res.writeHead(404); res.end() }
}).listen(0)
const B = `http://localhost:${server.address().port}`

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {})
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } })
const outside = []
await ctx.route('**/*', route => {
  const u = new URL(route.request().url())
  if (u.hostname === 'localhost' || u.protocol === 'blob:' || u.protocol === 'data:') return route.continue()
  outside.push(u.href)
  return route.abort('internetdisconnected')
})
const page = await ctx.newPage()
const pageErrors = []
page.on('pageerror', e => pageErrors.push(String(e)))
const engines = new Set()
page.on('console', m => {
  const t = m.text()
  const e = t.match(/^\[engine\] (.+?) ok/)
  if (e) engines.add(e[1])
  if (m.type() === 'error' || /\[engine\].*failed|LibreOffice failed/.test(t)) console.log('   console:', t.slice(0, 200))
})

const results = []
async function check(name, fn) {
  const t = Date.now()
  try {
    const detail = await fn()
    results.push([name, 'ok', `${((Date.now() - t) / 1000).toFixed(1)}s`, detail ?? ''])
  } catch (e) {
    const err = await page.locator('.note.err').allInnerTexts().catch(() => [])
    results.push([name, 'FAIL', `${((Date.now() - t) / 1000).toFixed(1)}s`, `${String(e.message || e).split('\n')[0]} ${err.join(' ')}`])
    await page.screenshot({ path: join(root, `offline-fail-${name}.png`) }).catch(() => {})
  }
}
const open = async slug => { await page.goto('about:blank'); await page.goto(`${B}/#/${slug}`); await page.waitForSelector('input[type=file]', { state: 'attached', timeout: 20000 }) }
const pick = files => page.locator('input[type=file]').first().setInputFiles(files.map(fx))
const button = name => page.getByRole('button', { name, exact: false }).first()
const downloadFirst = async () => {
  await page.waitForSelector('.result', { timeout: 300000 })
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.result .file-item button').first().click()])
  return d.suggestedFilename()
}

await check('home', async () => {
  await page.goto(`${B}/`)
  await page.waitForSelector('.tool-card')
  return `${await page.locator('.tool-card').count()} tools listed`
})
await check('merge-pdf', async () => { await open('merge-pdf'); await pick(['alpha.pdf', 'alpha.pdf']); await button('Merge 2 PDFs').click(); return downloadFirst() })
await check('compress-pdf', async () => { await open('compress-pdf'); await pick(['alpha.pdf']); await button('Compress PDF').click(); return downloadFirst() })
await check('word-to-pdf (LibreOffice)', async () => {
  await open('word-to-pdf'); await pick(['report.docx']); await button('Convert to PDF').click()
  const name = await downloadFirst()
  if (!engines.has('libreoffice')) throw new Error('LibreOffice was not used')
  return name
})
await check('compress-pdf (Ghostscript)', async () => {
  await open('compress-pdf'); await pick(['photo.pdf']); await button('Compress PDF').click()
  const name = await downloadFirst()
  if (!engines.has('ghostscript')) throw new Error('Ghostscript was not used')
  return `${name}: ${await page.locator('.result .note').first().innerText()}`
})
await check('compress-files (photo, docx, text, audio, video)', async () => {
  await open('compress-files'); await pick(['photo.jpg', 'report.docx', 'notes.txt', 'tone.wav', 'clip.mp4'])
  await button('Compress 5 files').click()
  await page.waitForSelector('.size-table', { timeout: 600000 })
  if (!engines.has('ffmpeg multi-thread')) throw new Error(`video engine: ${[...engines].join(', ')}`)
  return (await page.locator('.result .note').first().innerText()).trim()
})
await check('ocr-english', async () => {
  await open('ocr-pdf'); await pick(['scanphoto.jpg']); await button('Recognise text').click()
  await page.waitForSelector('textarea.text-out', { timeout: 120000 })
  const text = await page.locator('textarea.text-out').inputValue()
  if (!/invoice/i.test(text)) throw new Error(`unexpected text: ${text.slice(0, 80)}`)
  return text.split('\n')[0]
})
await check('ocr-french-language', async () => {
  await open('ocr-pdf'); await pick(['scanphoto.jpg'])
  await page.locator('select').first().selectOption('fra')
  await button('Recognise text').click()
  await page.waitForSelector('textarea.text-out', { timeout: 120000 })
  return 'French language pack loaded'
})

if (withAI) {
  await check('background-remover-people', async () => {
    await open('background-remover'); await pick(['photo.jpg'])
    await page.waitForSelector('text=Save image', { timeout: 300000 })
    return 'cut out'
  })
  await check('background-remover-objects', async () => {
    await button('Try the products').click()
    await page.waitForSelector('text=Save image', { timeout: 300000 })
    await page.waitForFunction(() => !document.querySelector('.progress'), null, { timeout: 300000 })
    const err = await page.locator('.note.err').allInnerTexts()
    if (err.length) throw new Error(err.join(' '))
    return 'cut out'
  })
  await check('passport-photo', async () => {
    await open('passport-id-photo'); await pick(['photo.jpg'])
    await page.waitForTimeout(1500)
    await button('Create photos').click()
    return downloadFirst()
  })
  await check('handwriting-ai', async () => {
    await open('handwriting-to-text'); await pick(['scanphoto.jpg'])
    await button('Convert to text').click()
    await page.waitForSelector('textarea.text-out', { timeout: 600000 })
    const text = await page.locator('textarea.text-out').inputValue()
    if (!text.trim()) throw new Error('no text read')
    return text.split('\n')[0].slice(0, 60)
  })
  await check('image-enhancer', async () => {
    // Enhancing starts by itself once a photo is picked; on computers with a graphics chip the AI
    // detail step runs too (the test machine has none, so only the quick fixes are checked here).
    await open('image-enhancer'); await pick(['photo.jpg'])
    const save = page.getByRole('button', { name: 'Save photo' })
    await save.waitFor({ timeout: 300000 })
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent?.includes('Save photo')); return b && !b.disabled }, null, { timeout: 300000 })
    await save.click()
    return downloadFirst()
  })
}

await browser.close()
server.close()

// The landing-page settings are fetched from markmix-digital.vercel.app when online; offline the
// app must simply carry on with its saved or built-in settings. Nothing else may go online.
// The update check (api.github.com) is also allowed: offline it simply finds nothing.
const unexpected = outside.filter(u => !u.startsWith('https://markmix-digital.vercel.app/api/pdf-suite') && !u.startsWith('https://api.github.com/repos/Markmix-Digital/markmix-pdf-suite/releases/latest'))
for (const r of results) console.log(`${r[1] === 'ok' ? '✓' : '✗'} ${r[0].padEnd(28)} ${r[2].padStart(6)}  ${r[3]}`)
console.log(`High-quality engines used: ${[...engines].join(', ') || 'none'}`)
console.log(`Requests that tried to go online: ${outside.length} (allowed: settings and update checks only)`)
for (const u of [...new Set(unexpected)]) console.log(`   ✗ ${u}`)
if (pageErrors.length) console.log('Page errors:\n  ' + pageErrors.slice(0, 5).join('\n  '))
const failed = results.filter(r => r[1] !== 'ok').length + (unexpected.length ? 1 : 0)
console.log(failed ? `\n${failed} problem(s): the desktop build is NOT ready.` : '\nEverything works offline.')
process.exit(failed ? 1 : 0)

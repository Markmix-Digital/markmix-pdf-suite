// After `vite build`: write one HTML file per page with its own title, description and
// preview tags (so each tool shows up properly on Google and in WhatsApp link previews),
// plus sitemap.xml and robots.txt.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const SITE = 'https://markmixpdf.vercel.app'
const meta = JSON.parse(readFileSync(join(root, 'src/tools/meta.json'), 'utf8'))
const template = readFileSync(join(dist, 'index.html'), 'utf8')

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function page(path, title, description) {
  const url = `${SITE}${path === '/' ? '/' : path}`
  let html = template
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(description)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(description)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
  if (path !== '/') {
    const dir = join(dist, path.slice(1))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'index.html'), html)
  }
  return url
}

const urls = [`${SITE}/`]
for (const t of meta.tools) urls.push(page(`/${t.slug}`, `${t.name} — Free & private | Markmix PDF Suite`, t.seo))
for (const [p, title, d] of [
  ['/support', 'Support Markmix — Markmix PDF Suite', 'Markmix PDF Suite is free and open source. Here is how you can help keep it that way.'],
  ['/privacy', 'Privacy — Markmix PDF Suite', 'Your files never leave your device. Here is exactly how Markmix PDF Suite handles your data.'],
  ['/offline', 'Use offline — Markmix PDF Suite', 'Save every Markmix PDF Suite tool on your device, or get the Windows app, and work with no internet connection.'],
  ['/changelog', "What's new — Markmix PDF Suite", 'New tools and improvements in Markmix PDF Suite.'],
  ['/feedback', 'Feedback & bug reports — Markmix PDF Suite', 'Tell us what to improve, report a bug or suggest a new tool.']
]) urls.push(page(p, title, d))

const today = new Date().toISOString().slice(0, 10)
writeFileSync(join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`)
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`Prerendered ${urls.length} pages + sitemap.xml`)

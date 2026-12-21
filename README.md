# Markmix PDF Suite

**35 free PDF, image and document tools that run entirely in your browser.**
No sign-up, no limits, no ads — and your files never leave your device.

Made by [Markmix Digital](https://markmix-digital.vercel.app) · Live at **[markmixpdf.vercel.app](https://markmixpdf.vercel.app)**

---

## Tools

| Category | Tools |
| --- | --- |
| **Organize** | Merge PDF · Split PDF · Organize PDF · Compare PDF |
| **Optimize & Print** | Compress PDF · Repair PDF · Grayscale PDF · Booklet & Print Layout |
| **Convert to PDF** | JPG to PDF (with camera) · Word to PDF · Excel to PDF · PowerPoint to PDF |
| **Convert from PDF** | PDF to JPG · PDF to Word · PDF to Excel · PDF to Markdown |
| **Edit** | Edit PDF · Rotate PDF · Page Numbers · Watermark · Crop PDF · PDF Forms |
| **Security & Signing** | Unlock PDF · Protect PDF (AES-256) · Sign PDF · Redact PDF |
| **Scan & Text** | Document Scanner · OCR PDF · Handwriting to Text |
| **Image Tools** | Image Enhancer · Background Remover · Passport & ID Photo · Image Converter & Resizer |
| **Write** | Markmix Writer (word processor: save as Word, PDF, TXT, Markdown, HTML, RTF) |

Every tool supports batch processing where it makes sense, and results can be passed straight into another tool.

## Why it's different

- **Private by design.** Everything runs on the user's device with JavaScript and WebAssembly. No file is ever uploaded.
- **Free for real.** The features other sites charge for (batch, big files, no ads, OCR, signing) are all free.
- **Works offline.** Install it as an app on a phone or computer (PWA). Engines and AI models are cached after first use.
- **Light on data.** Each tool's code loads only when it's opened. Big downloads (AI models) show their size first.
- **Share from other apps.** On Android, share a PDF or photo from WhatsApp straight into the suite.

## Tech

React + TypeScript + Vite, deployed on Vercel.

| Job | Library |
| --- | --- |
| Read and render PDFs | [PDF.js](https://github.com/mozilla/pdf.js) |
| Edit and create PDFs | [pdf-lib (Cantoo fork)](https://github.com/cantoo-scribe/pdf-lib) |
| Encrypt, decrypt, repair, optimise | [qpdf](https://github.com/qpdf/qpdf) compiled to WebAssembly |
| OCR | [Tesseract.js](https://github.com/naptha/tesseract.js) (English engine self-hosted) |
| Handwriting | [TrOCR](https://huggingface.co/Xenova/trocr-small-handwritten) via [Transformers.js](https://github.com/huggingface/transformers.js) |
| Image enhancement | [UpscalerJS ESRGAN](https://upscalerjs.com) + TensorFlow.js (model self-hosted) |
| Background removal | [@imgly/background-removal](https://github.com/imgly/background-removal-js) |
| Word | [docx-preview](https://github.com/VolodymyrBaydalka/docxjs), [docx](https://github.com/dolanmiu/docx), [mammoth](https://github.com/mwilliamson/mammoth.js) |
| Excel | [ExcelJS](https://github.com/exceljs/exceljs) |
| Writer | [TipTap](https://tiptap.dev) |

PowerPoint reading, the document scanner (edge detection and perspective correction) and the print layouts are written from scratch in `src/lib`.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

`npm run dev` and `npm run build` copy the OCR engine and AI model into `public/engines` first, so they are served from the site itself.

## Deploy

1. Import the repo into Vercel (framework preset: **Vite**). The build command and output folder are read from `package.json` / `vercel.json`.
2. Optional — feedback form: add these environment variables in Vercel → Settings → Environment Variables:
   - `RESEND_API_KEY` — your [Resend](https://resend.com) API key
   - `FEEDBACK_TO` — the inbox that receives feedback
   - `FEEDBACK_FROM` — a sender on your verified Resend domain (optional)
3. Optional — donations: fill in the links in `src/pages/Static.tsx` (`SUPPORT_LINKS`). Buttons appear once a link is set.
4. Turn on **Web Analytics** in the Vercel project to see visitor numbers (no cookies).

## Project layout

```
src/
  tools/meta.json      # the list of tools, categories and SEO text
  tools/impl/*.tsx     # one file per tool (loaded only when opened)
  lib/                 # PDF, image, OCR, office and scanner engines
  components/          # shared UI: file drop, results, page editor, signature pad…
  pages/               # home, support, privacy, changelog, feedback, share target
scripts/prerender.mjs  # writes an HTML page per tool for Google and link previews
api/feedback.ts        # the only server code: sends feedback emails via Resend
```

### Adding a tool

1. Add an entry to `src/tools/meta.json`.
2. Create `src/tools/impl/<slug>.tsx` with a default-exported component.

That's it — the home page, search, routing, sitemap and SEO page are generated from the list.

## Apps (Windows, macOS, Linux, Android)

The apps (Windows, macOS, Linux and Android) are this same suite in a small native window ([Tauri](https://tauri.app)), with every
engine, OCR language and AI model built in, so all 35 tools work with no internet connection.
Download it from [Releases](https://github.com/Markmix-Digital/markmix-pdf-suite/releases/latest):
an installer (`-Setup.exe`), a portable `.zip`, and an `.msi` for offices and schools.

It is built and tested by `.github/workflows/desktop.yml`:

1. `npm run fetch-models` downloads the AI models into `desktop/models`.
2. `npm run build:desktop` builds the suite with `VITE_DESKTOP=1` into `dist-desktop`.
3. `node scripts/test-offline.mjs` runs the tools, AI included, with every outside request blocked.
4. Tauri packs `dist-desktop` into the app (`desktop/src-tauri`), and the release is published.

To release a new version: bump the version in `package.json`, `desktop/src-tauri/tauri.conf.json` and
`desktop/src-tauri/Cargo.toml`, then push a tag such as `v1.3.0`.

## Landing page settings

The landing page (headline, announcement bar, tool names, order, visibility, badges, featured row and
the Donate button) is controlled from the Markmix Digital dashboard → **PDF Suite**. The suite reads
`https://markmix-digital.vercel.app/api/pdf-suite`, keeps the last copy on the device, and falls back to
the built-in settings in `src/lib/siteConfig.ts` when offline.

## Roadmap

- QR Code Generator · Flatten PDF · Remove Hidden Data · Image Watermark · Read Aloud · Photo Collage · Extract Text
- Workflows (save a chain of tools and run it in one go)
- High-quality Office conversion with LibreOffice compiled to WebAssembly (optional download)
- Face restoration in Image Enhancer
- More languages (French first)

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU AGPL-3.0](LICENSE.md). You can use, study, change and share this software. If you run a modified version for other people, you must share your changes under the same license.

© Markmix Digital

import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditor, EditorContent, Node, mergeAttributes, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import { TextStyleKit } from '@tiptap/extension-text-style'
import { TableKit } from '@tiptap/extension-table'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import {
  Bold, Italic, Underline, Strikethrough, List, ListOrdered, AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Undo2, Redo2, Link2, ImagePlus, Table2, Minus, Quote, Search, FilePlus2, FolderOpen, Download, Highlighter, Baseline, SeparatorHorizontal, Trash2, Printer
} from 'lucide-react'
import { baseName, downloadBlob, readBytes } from '../../lib/files'
import { deleteDoc, getDoc, listDocs, newId, saveDoc, type StoredDoc } from '../../lib/docStore'
import { markdownToHtml, toDocx, toHtmlDocument, toMarkdown, toRtf } from '../../lib/writerExport'

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'div.page-break' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: 'page-break' })],
  addCommands() { return { setPageBreak: () => ({ commands }: any) => commands.insertContent({ type: this.name }) } as any }
})

const FONTS = ['Calibri, Carlito, Arial, sans-serif', 'Arial, Helvetica, sans-serif', "'Times New Roman', Times, serif", 'Georgia, serif', "'Courier New', monospace", 'Verdana, sans-serif', "'Trebuchet MS', sans-serif", "'Comic Sans MS', cursive"]
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72]
const LAST = 'mx-writer-last'

function Btn({ on, title, onClick, children, disabled }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return <button className={`btn btn-sm ${on ? 'btn-primary' : 'btn-outline'}`} style={{ padding: '6px 8px' }} title={title} aria-label={title} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={onClick}>{children}</button>
}

function FindReplace({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [find, setFind] = useState('')
  const [rep, setRep] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const matches = useCallback(() => {
    const out: { from: number; to: number }[] = []
    if (!find) return out
    const q = find.toLowerCase()
    editor.state.doc.descendants((n, pos) => {
      if (!n.isText || !n.text) return
      const t = n.text.toLowerCase()
      let i = t.indexOf(q)
      while (i >= 0) { out.push({ from: pos + i, to: pos + i + find.length }); i = t.indexOf(q, i + find.length) }
    })
    return out
  }, [editor, find])
  const next = () => {
    const m = matches(); setCount(m.length)
    if (!m.length) return
    const cur = editor.state.selection.to
    const hit = m.find(x => x.from >= cur) ?? m[0]
    editor.chain().focus().setTextSelection(hit).scrollIntoView().run()
  }
  const replaceAll = () => {
    const m = matches(); setCount(m.length)
    if (!m.length) return
    let tr = editor.state.tr
    for (const x of [...m].reverse()) tr = rep ? tr.insertText(rep, x.from, x.to) : tr.delete(x.from, x.to)
    editor.view.dispatch(tr)
  }
  return (
    <div className="row" style={{ background: 'var(--surface-2)', padding: 8, borderRadius: 12 }}>
      <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Find" value={find} onChange={e => { setFind(e.target.value); setCount(null) }} onKeyDown={e => e.key === 'Enter' && next()} autoFocus />
      <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="Replace with" value={rep} onChange={e => setRep(e.target.value)} />
      <button className="btn btn-sm btn-outline" onClick={next}>Find next</button>
      <button className="btn btn-sm btn-outline" onClick={replaceAll}>Replace all</button>
      {count !== null && <span className="status">{count} found</span>}
      <button className="btn btn-sm btn-outline" onClick={onClose}>Close</button>
    </div>
  )
}

type Initial = { title: string; html: string; page: 'A4' | 'Letter' }

/** Loads the last document on this device first, then opens the editor with it. */
export default function MarkmixWriter() {
  const [state, setState] = useState<{ id: string; initial: Initial } | null>(null)
  useEffect(() => {
    let last = ''
    try { last = localStorage.getItem(LAST) || '' } catch { /* private mode */ }
    ;(last ? getDoc(last) : Promise.resolve(undefined)).then(d => setState(d
      ? { id: d.id, initial: { title: d.title, html: d.html, page: d.page } }
      : { id: newId(), initial: { title: 'Untitled document', html: '', page: 'A4' } }))
  }, [])
  if (!state) return <div className="panel status">Opening Markmix Writer…</div>
  return <Writer key={state.id} docId={state.id} initial={state.initial} onSwitch={(id, initial) => setState({ id, initial })} />
}

function Writer({ docId, initial, onSwitch }: { docId: string; initial: Initial; onSwitch: (id: string, initial: Initial) => void }) {
  const [title, setTitle] = useState(initial.title)
  const [page, setPage] = useState<'A4' | 'Letter'>(initial.page)
  const [saved, setSaved] = useState<'saved' | 'saving' | ''>('')
  const [showFind, setShowFind] = useState(false)
  const [docs, setDocs] = useState<StoredDoc[] | null>(null)
  const [menu, setMenu] = useState(false)
  const [err, setErr] = useState('')
  const ready = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      Image.configure({ allowBase64: true }),
      TextStyleKit,
      TableKit.configure({ table: { resizable: true } }),
      CharacterCount,
      Placeholder.configure({ placeholder: 'Start typing your document…' }),
      PageBreak
    ],
    content: initial.html,
    editorProps: { attributes: { class: 'writer-page', spellcheck: 'true' } },
    onUpdate: () => schedule()
  })

  const persist = useCallback(async () => {
    if (!editor || editor.isDestroyed) return
    setSaved('saving')
    await saveDoc({ id: docId, title, html: editor.getHTML(), page, updated: Date.now() })
    try { localStorage.setItem(LAST, docId) } catch { /* private mode */ }
    setSaved('saved')
  }, [editor, docId, title, page])
  const schedule = () => { window.clearTimeout(saveTimer.current); saveTimer.current = window.setTimeout(() => persistRef.current(), 800) }
  const persistRef = useRef(persist); persistRef.current = persist
  useEffect(() => { if (ready.current) schedule(); ready.current = true }, [title, page]) // eslint-disable-line
  useEffect(() => () => { window.clearTimeout(saveTimer.current); persistRef.current() }, []) // save when leaving

  if (!editor) return null
  const e = editor
  const ts = e.getAttributes('textStyle')
  const words = e.storage.characterCount?.words?.() ?? 0
  const name = title.trim() || 'document'

  const newDoc = async () => { await persist(); setMenu(false); onSwitch(newId(), { title: 'Untitled document', html: '', page }) }
  const openStored = async (d: StoredDoc) => { await persist(); onSwitch(d.id, { title: d.title, html: d.html, page: d.page }) }
  const importFile = async (f: File) => {
    setErr('')
    try {
      const ext = f.name.split('.').pop()?.toLowerCase()
      let html = ''
      if (ext === 'docx') {
        const mammoth = await import('mammoth')
        html = (await mammoth.convertToHtml({ arrayBuffer: (await readBytes(f)).buffer as ArrayBuffer }, { convertImage: mammoth.images.dataUri, styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"] } as any)).value
      } else if (ext === 'md' || ext === 'markdown') html = markdownToHtml(await f.text())
      else if (ext === 'html' || ext === 'htm') html = new DOMParser().parseFromString(await f.text(), 'text/html').body.innerHTML
      else html = (await f.text()).split('\n').map(l => `<p>${l.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))}</p>`).join('')
      await persist()
      const id = newId(), t = baseName(f.name)
      await saveDoc({ id, title: t, html, page, updated: Date.now() })
      try { localStorage.setItem(LAST, id) } catch { /* private mode */ }
      onSwitch(id, { title: t, html, page })
    } catch { setErr('This file could not be opened.') }
  }
  const exportAs = async (fmt: 'docx' | 'pdf' | 'txt' | 'md' | 'html' | 'rtf') => {
    setMenu(false)
    const json = e.getJSON() as any
    if (fmt === 'docx') return downloadBlob(await toDocx(json, page), `${name}.docx`)
    if (fmt === 'txt') return downloadBlob(new Blob([e.getText({ blockSeparator: '\n\n' })], { type: 'text/plain' }), `${name}.txt`)
    if (fmt === 'md') return downloadBlob(new Blob([toMarkdown(json)], { type: 'text/markdown' }), `${name}.md`)
    if (fmt === 'rtf') return downloadBlob(new Blob([toRtf(json)], { type: 'application/rtf' }), `${name}.rtf`)
    const html = toHtmlDocument(name, e.getHTML(), page)
    if (fmt === 'html') return downloadBlob(new Blob([html], { type: 'text/html' }), `${name}.html`)
    // PDF: the browser's own print engine makes a sharp PDF with real, selectable text.
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    document.body.appendChild(frame)
    frame.contentDocument!.open(); frame.contentDocument!.write(html); frame.contentDocument!.close()
    frame.contentDocument!.title = name
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 60_000) }, 300)
  }
  const addImage = (f: File) => { const r = new FileReader(); r.onload = () => e.chain().focus().setImage({ src: String(r.result) }).run(); r.readAsDataURL(f) }
  const addLink = () => {
    const prev = e.getAttributes('link').href
    const url = window.prompt('Link address (leave empty to remove)', prev ?? 'https://')
    if (url === null) return
    if (!url) e.chain().focus().unsetLink().run()
    else e.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }
  const style = e.isActive('heading', { level: 1 }) ? 'h1' : e.isActive('heading', { level: 2 }) ? 'h2' : e.isActive('heading', { level: 3 }) ? 'h3' : e.isActive('blockquote') ? 'quote' : 'p'
  const setStyle = (v: string) => {
    const c = e.chain().focus()
    if (v === 'p') c.setParagraph().run()
    else if (v === 'quote') c.toggleBlockquote().run()
    else c.setHeading({ level: +v.slice(1) as 1 | 2 | 3 }).run()
  }

  return (
    <div className="stack writer">
      <style>{`
        .writer-bar { position: sticky; top: 62px; z-index: 6; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 8px; display: grid; gap: 6px; box-shadow: var(--shadow); }
        .writer-bar .select { min-height: 34px; padding: 4px 8px; width: auto; font-size: 13px; }
        .writer-desk { background: var(--surface-2); border-radius: 14px; padding: 24px 12px; overflow-x: auto; }
        .writer-page { background: #fff; color: #111; width: ${page === 'A4' ? '21cm' : '21.59cm'}; max-width: 100%; min-height: ${page === 'A4' ? '29.7cm' : '27.94cm'}; margin: 0 auto; padding: 2.54cm; box-shadow: 0 2px 12px rgba(0,0,0,.15); outline: none; font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; font-size: 12pt; line-height: 1.45; }
        @media (max-width: 700px) { .writer-page { padding: 1.2cm 0.9cm; min-height: 60vh; } }
        .writer-page p { margin: 0 0 8pt; } .writer-page h1 { font-size: 24pt; margin: 12pt 0 8pt; } .writer-page h2 { font-size: 18pt; margin: 10pt 0 6pt; } .writer-page h3 { font-size: 14pt; margin: 8pt 0 4pt; }
        .writer-page blockquote { border-left: 3px solid #ccc; margin: 0 0 8pt; padding-left: 12px; color: #444; }
        .writer-page table { border-collapse: collapse; width: 100%; margin: 6pt 0; table-layout: fixed; }
        .writer-page td, .writer-page th { border: 1px solid #bbb; padding: 4px 6px; vertical-align: top; position: relative; }
        .writer-page th { background: #efeff5; }
        .writer-page .selectedCell:after { content: ''; position: absolute; inset: 0; background: rgba(79,43,217,.12); pointer-events: none; }
        .writer-page .column-resize-handle { position: absolute; right: -2px; top: 0; bottom: 0; width: 4px; background: #6D44FF; }
        .writer-page img { max-width: 100%; height: auto; } .writer-page img.ProseMirror-selectednode { outline: 3px solid #6D44FF; }
        .writer-page a { color: #1F6FD1; }
        .writer-page .page-break { border-top: 2px dashed #b9b4d6; margin: 18pt 0; position: relative; }
        .writer-page .page-break:after { content: 'Page break'; position: absolute; top: -9px; left: 50%; transform: translateX(-50%); background: #fff; color: #8a84b0; font-size: 10px; padding: 0 6px; }
        .writer-page p.is-editor-empty:first-child::before { content: attr(data-placeholder); color: #aaa; float: left; height: 0; pointer-events: none; }
        .writer-page hr { border: 0; border-top: 1px solid #ccc; margin: 12pt 0; }
      `}</style>

      <div className="row">
        <input className="input" style={{ flex: 1, minWidth: 180, fontWeight: 700, fontSize: 17 }} value={title} onChange={ev => setTitle(ev.target.value)} aria-label="Document title" />
        <span className="status">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved on this device' : ''}</span>
        <div style={{ position: 'relative' }}>
          <button className="btn btn-primary" onClick={() => setMenu(m => !m)}><Download size={17} /> Save as</button>
          {menu && <div className="panel" style={{ position: 'absolute', right: 0, top: 50, zIndex: 20, width: 230, padding: 8, display: 'grid', gap: 4 }}>
            {([['docx', 'Word document (.docx)'], ['pdf', 'PDF (print → Save as PDF)'], ['txt', 'Plain text (.txt)'], ['md', 'Markdown (.md)'], ['html', 'Web page (.html)'], ['rtf', 'Rich text (.rtf)']] as const).map(([f, l]) =>
              <button key={f} className="btn btn-sm btn-outline" style={{ justifyContent: 'flex-start' }} onClick={() => exportAs(f)}>{f === 'pdf' ? <Printer size={15} /> : null}{l}</button>)}
          </div>}
        </div>
        <button className="btn btn-outline" onClick={newDoc}><FilePlus2 size={17} /> New</button>
        <button className="btn btn-outline" onClick={async () => setDocs(await listDocs())}><FolderOpen size={17} /> My documents</button>
        <label className="btn btn-outline">Open file<input type="file" hidden accept=".docx,.txt,.md,.markdown,.html,.htm" onChange={ev => { ev.target.files?.[0] && importFile(ev.target.files[0]); ev.target.value = '' }} /></label>
      </div>
      {err && <div className="note err">{err}</div>}
      {docs && <div className="panel stack">
        <div className="row"><strong>Documents on this device</strong><button className="btn btn-sm btn-outline" style={{ marginLeft: 'auto' }} onClick={() => setDocs(null)}>Close</button></div>
        {!docs.length && <div className="status">No saved documents yet.</div>}
        <div className="file-list">{docs.map(d => (
          <div key={d.id} className="file-item">
            <button className="name" style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', padding: 0 }} onClick={() => openStored(d)}>{d.title || 'Untitled'}</button>
            <span className="size">{new Date(d.updated).toLocaleString()}</span>
            <button className="icon-btn" style={{ width: 32, height: 32 }} aria-label="Delete document" onClick={async () => { if (window.confirm(`Delete “${d.title}” from this device?`)) { await deleteDoc(d.id); setDocs(await listDocs()) } }}><Trash2 size={15} /></button>
          </div>
        ))}</div>
      </div>}

      <div className="writer-bar">
        <div className="toolbar">
          <Btn title="Undo" onClick={() => e.chain().focus().undo().run()} disabled={!e.can().undo()}><Undo2 size={16} /></Btn>
          <Btn title="Redo" onClick={() => e.chain().focus().redo().run()} disabled={!e.can().redo()}><Redo2 size={16} /></Btn>
          <select className="select" value={style} onChange={ev => setStyle(ev.target.value)} aria-label="Paragraph style">
            <option value="p">Normal text</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="quote">Quote</option>
          </select>
          <select className="select" value={ts.fontFamily ?? ''} onChange={ev => ev.target.value ? e.chain().focus().setFontFamily(ev.target.value).run() : e.chain().focus().unsetFontFamily().run()} aria-label="Font">
            <option value="">Default font</option>{FONTS.map(f => <option key={f} value={f}>{f.split(',')[0].replace(/'/g, '')}</option>)}
          </select>
          <select className="select" value={ts.fontSize ? parseFloat(ts.fontSize) : ''} onChange={ev => ev.target.value ? e.chain().focus().setFontSize(`${ev.target.value}pt`).run() : e.chain().focus().unsetFontSize().run()} aria-label="Font size">
            <option value="">Size</option>{SIZES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <Btn title="Bold" on={e.isActive('bold')} onClick={() => e.chain().focus().toggleBold().run()}><Bold size={16} /></Btn>
          <Btn title="Italic" on={e.isActive('italic')} onClick={() => e.chain().focus().toggleItalic().run()}><Italic size={16} /></Btn>
          <Btn title="Underline" on={e.isActive('underline')} onClick={() => e.chain().focus().toggleUnderline().run()}><Underline size={16} /></Btn>
          <Btn title="Strikethrough" on={e.isActive('strike')} onClick={() => e.chain().focus().toggleStrike().run()}><Strikethrough size={16} /></Btn>
          <label className="btn btn-sm btn-outline" style={{ padding: '6px 8px' }} title="Text colour"><Baseline size={16} color={ts.color ?? undefined} /><input type="color" hidden onChange={ev => e.chain().focus().setColor(ev.target.value).run()} /></label>
          <label className="btn btn-sm btn-outline" style={{ padding: '6px 8px' }} title="Highlight"><Highlighter size={16} /><input type="color" hidden defaultValue="#FFF176" onChange={ev => e.chain().focus().toggleHighlight({ color: ev.target.value }).run()} /></label>
        </div>
        <div className="toolbar">
          <Btn title="Align left" on={e.isActive({ textAlign: 'left' })} onClick={() => e.chain().focus().setTextAlign('left').run()}><AlignLeft size={16} /></Btn>
          <Btn title="Centre" on={e.isActive({ textAlign: 'center' })} onClick={() => e.chain().focus().setTextAlign('center').run()}><AlignCenter size={16} /></Btn>
          <Btn title="Align right" on={e.isActive({ textAlign: 'right' })} onClick={() => e.chain().focus().setTextAlign('right').run()}><AlignRight size={16} /></Btn>
          <Btn title="Justify" on={e.isActive({ textAlign: 'justify' })} onClick={() => e.chain().focus().setTextAlign('justify').run()}><AlignJustify size={16} /></Btn>
          <select className="select" value={ts.lineHeight ?? ''} onChange={ev => ev.target.value ? e.chain().focus().setLineHeight(ev.target.value).run() : e.chain().focus().unsetLineHeight().run()} aria-label="Line spacing">
            <option value="">Line spacing</option>{['1', '1.15', '1.5', '2'].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
          <Btn title="Bullet list" on={e.isActive('bulletList')} onClick={() => e.chain().focus().toggleBulletList().run()}><List size={16} /></Btn>
          <Btn title="Numbered list" on={e.isActive('orderedList')} onClick={() => e.chain().focus().toggleOrderedList().run()}><ListOrdered size={16} /></Btn>
          <Btn title="Quote" on={e.isActive('blockquote')} onClick={() => e.chain().focus().toggleBlockquote().run()}><Quote size={16} /></Btn>
          <Btn title="Link" on={e.isActive('link')} onClick={addLink}><Link2 size={16} /></Btn>
          <label className="btn btn-sm btn-outline" style={{ padding: '6px 8px' }} title="Insert image"><ImagePlus size={16} /><input type="file" hidden accept="image/*" onChange={ev => { ev.target.files?.[0] && addImage(ev.target.files[0]); ev.target.value = '' }} /></label>
          <Btn title="Insert table" onClick={() => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 size={16} /></Btn>
          <Btn title="Horizontal line" onClick={() => e.chain().focus().setHorizontalRule().run()}><Minus size={16} /></Btn>
          <Btn title="Page break" onClick={() => (e.chain().focus() as any).setPageBreak().run()}><SeparatorHorizontal size={16} /></Btn>
          <Btn title="Find and replace" on={showFind} onClick={() => setShowFind(s => !s)}><Search size={16} /></Btn>
          <select className="select" value={page} onChange={ev => setPage(ev.target.value as 'A4' | 'Letter')} aria-label="Page size"><option>A4</option><option>Letter</option></select>
        </div>
        {e.isActive('table') && <div className="toolbar">
          <span className="status">Table:</span>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().addRowAfter().run()}>+ Row</button>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().addColumnAfter().run()}>+ Column</button>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().deleteRow().run()}>− Row</button>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().deleteColumn().run()}>− Column</button>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().mergeOrSplit().run()}>Merge / split</button>
          <button className="btn btn-sm btn-outline" onClick={() => e.chain().focus().deleteTable().run()}>Delete table</button>
        </div>}
        {showFind && <FindReplace editor={e} onClose={() => setShowFind(false)} />}
      </div>

      <div className="writer-desk"><EditorContent editor={e} /></div>
      <div className="row status" style={{ justifyContent: 'space-between' }}>
        <span>{words} words · {e.storage.characterCount?.characters?.() ?? 0} characters</span>
        <span>Documents are saved automatically, only on this device.</span>
      </div>
    </div>
  )
}

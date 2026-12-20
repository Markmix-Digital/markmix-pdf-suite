import { useCallback, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { openPdf, PasswordError } from '../lib/pdf'
import { readBytes } from '../lib/files'

/** Load one PDF for preview (pdf.js) and keep its bytes for editing (pdf-lib). */
export function usePdf() {
  const [file, setFile] = useState<File | null>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [locked, setLocked] = useState(false)

  const load = useCallback(async (f: File) => {
    setLoading(true); setError(''); setLocked(false)
    try {
      const b = await readBytes(f)
      setFile(f); setBytes(b)
      setDoc(await openPdf(b))
    } catch (e: any) {
      if (e instanceof PasswordError) { setLocked(true); setError('This PDF is password protected. Unlock it first with Unlock PDF.') }
      else setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  const clear = useCallback(() => { doc?.loadingTask.destroy(); setFile(null); setBytes(null); setDoc(null); setError(''); setLocked(false) }, [doc])
  return { file, bytes, doc, error, loading, locked, load, clear }
}

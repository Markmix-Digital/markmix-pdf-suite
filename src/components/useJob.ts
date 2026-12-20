import { useCallback, useState } from 'react'
import type { OutFile } from '../lib/files'

export function useJob() {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [results, setResults] = useState<OutFile[]>([])
  const [note, setNote] = useState('')

  const run = useCallback(async (fn: (p: (v: number, label?: string) => void) => Promise<OutFile[] | void>) => {
    setBusy(true); setError(''); setResults([]); setProgress(0); setLabel(''); setNote('')
    try {
      const out = await fn((v, l) => { setProgress(v); if (l) setLabel(l) })
      if (out) setResults(out)
    } catch (e: any) {
      console.error(e)
      setError(e?.message || 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }, [])

  const reset = useCallback(() => { setResults([]); setError(''); setProgress(0); setNote('') }, [])
  return { busy, progress, label, error, results, note, setNote, setError, run, reset }
}

/** Let the browser paint between heavy steps so progress bars move. */
export const tick = () => new Promise(r => setTimeout(r, 0))

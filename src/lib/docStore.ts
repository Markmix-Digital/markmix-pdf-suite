// Markmix Writer saves documents in this browser's IndexedDB, so work survives closing the tab.
// Nothing is sent anywhere. Documents stay only on this device and browser.
export type StoredDoc = { id: string; title: string; html: string; page: 'A4' | 'Letter'; updated: number }

const DB = 'markmix-writer', STORE = 'docs'

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}

export const saveDoc = (d: StoredDoc) => tx('readwrite', s => s.put(d)).catch(() => undefined)
export const deleteDoc = (id: string) => tx('readwrite', s => s.delete(id)).catch(() => undefined)
export const getDoc = (id: string) => tx<StoredDoc | undefined>('readonly', s => s.get(id)).catch(() => undefined)
export const listDocs = () => tx<StoredDoc[]>('readonly', s => s.getAll()).then(l => l.sort((a, b) => b.updated - a.updated)).catch(() => [] as StoredDoc[])
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

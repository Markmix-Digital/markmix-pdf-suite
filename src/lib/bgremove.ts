// Background removal with an AI model that runs on the device (IMG.LY, AGPL-3.0).
// The model (about 40 MB) downloads once from IMG.LY's CDN and is then cached by the browser.
export const BG_MODEL_SIZE = '40 MB'

export async function removeBackground(image: Blob, onProgress?: (v: number, label: string) => void): Promise<Blob> {
  const { removeBackground } = await import('@imgly/background-removal')
  return removeBackground(image, {
    model: 'isnet_quint8',
    output: { format: 'image/png', quality: 1 },
    progress: (key: string, current: number, total: number) => {
      if (!onProgress || !total) return
      onProgress(current / total, key.startsWith('fetch') ? `Downloading AI model (one time, ~${BG_MODEL_SIZE})…` : 'Removing background…')
    }
  })
}

/** Put a cut-out (transparent PNG) on a solid colour. */
export async function flattenOn(png: Blob, color: string): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(png)
  const c = document.createElement('canvas')
  c.width = bmp.width; c.height = bmp.height
  const g = c.getContext('2d')!
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0)
  bmp.close()
  return c
}

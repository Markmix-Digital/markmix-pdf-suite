// Passes files from one tool's result (or the phone's share menu) into the next tool, without leaving the device.
let pending: File[] = []

export function handOff(files: { name: string; blob: Blob }[]) {
  pending = files.map(f => new File([f.blob], f.name, { type: f.blob.type }))
}

export function takeHandOff(): File[] {
  const f = pending
  pending = []
  return f
}

export function hasHandOff() {
  return pending.length > 0
}

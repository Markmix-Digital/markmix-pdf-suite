// Translation-ready: every shared UI string goes through t(). Add a new language by copying `en`
// into a new file (e.g. fr.ts) and registering it below.
const en = {
  'drop.title': 'Drop your files here',
  'drop.titleOne': 'Drop your file here',
  'drop.or': 'or',
  'drop.choose': 'Choose files',
  'drop.chooseOne': 'Choose file',
  'drop.camera': 'Use camera',
  'drop.private': 'Processed on your device. Nothing is uploaded.',
  'result.ready': 'Your file is ready',
  'result.readyMany': 'Your files are ready',
  'result.download': 'Download',
  'result.downloadAll': 'Download all (.zip)',
  'result.share': 'Share',
  'result.next': 'Continue with another tool',
  'result.startOver': 'Start over',
  'common.working': 'Working…',
  'common.remove': 'Remove',
  'common.addMore': 'Add more files',
  'trust.free': '100% free',
  'trust.nosignup': 'No sign-up',
  'trust.private': 'Your files never leave your device',
  'trust.open': 'Open source',
  'search.placeholder': 'What do you want to do? e.g. compress, sign, passport…'
} as const

export type Key = keyof typeof en
const dictionaries: Record<string, Partial<Record<Key, string>>> = { en }

let lang = 'en'
export function setLanguage(l: string) { if (dictionaries[l]) lang = l }
export function t(key: Key): string {
  return dictionaries[lang]?.[key] ?? en[key]
}

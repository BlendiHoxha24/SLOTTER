import { Settings } from 'luxon'
import { en, type Messages } from './en'

/**
 * Minimal i18n: every UI string comes from a message catalogue keyed by dot paths.
 * Adding Albanian = adding `sq.ts` with the same shape (typed as Messages) and registering it below.
 */
const catalogues: Record<string, Messages> = { en }
let locale = 'en'
// Luxon would otherwise format with the browser's locale; keep it on the app's locale.
Settings.defaultLocale = locale

export function setLocale(next: string) {
  locale = catalogues[next] ? next : 'en'
  Settings.defaultLocale = locale
  document.documentElement.lang = locale
}

export const getLocale = () => locale

type Leaves<T, P extends string = ''> = T extends string
  ? P
  : { [K in keyof T & string]: Leaves<T[K], P extends '' ? K : `${P}.${K}`> }[keyof T & string]

export type MessageKey = Leaves<Messages>

export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  let node: unknown = catalogues[locale]
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part]
  const value = typeof node === 'string' ? node : key
  return value.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`))
}

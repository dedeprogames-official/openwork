import { createSignal } from "solid-js"

/**
 * The interface language. English text is the key: `t("Your Day")` shows the English string until a translation is
 * loaded, so any English text on screen can be translated where it is drawn. Translation files map a short hash of
 * the English text to the translated text, so they stay small and a changed English string simply falls back to
 * English until it is translated again.
 */
export type Locale = (typeof LOCALES)[number]["code"]

export const LOCALES = [
  { code: "en", name: "English", english: "English", tag: "en" },
  { code: "ar", name: "العربية", english: "Arabic", tag: "ar" },
  { code: "bn", name: "বাংলা", english: "Bengali", tag: "bn" },
  { code: "br", name: "Português (Brasil)", english: "Brazilian Portuguese", tag: "pt-BR" },
  { code: "bs", name: "Bosanski", english: "Bosnian", tag: "bs" },
  { code: "da", name: "Dansk", english: "Danish", tag: "da" },
  { code: "de", name: "Deutsch", english: "German", tag: "de" },
  { code: "el", name: "Ελληνικά", english: "Greek", tag: "el" },
  { code: "es", name: "Español", english: "Spanish", tag: "es" },
  { code: "fr", name: "Français", english: "French", tag: "fr" },
  { code: "it", name: "Italiano", english: "Italian", tag: "it" },
  { code: "ja", name: "日本語", english: "Japanese", tag: "ja" },
  { code: "ko", name: "한국어", english: "Korean", tag: "ko" },
  { code: "no", name: "Norsk", english: "Norwegian", tag: "nb" },
  { code: "pl", name: "Polski", english: "Polish", tag: "pl" },
  { code: "ru", name: "Русский", english: "Russian", tag: "ru" },
  { code: "th", name: "ไทย", english: "Thai", tag: "th" },
  { code: "tr", name: "Türkçe", english: "Turkish", tag: "tr" },
  { code: "uk", name: "Українська", english: "Ukrainian", tag: "uk" },
  { code: "vi", name: "Tiếng Việt", english: "Vietnamese", tag: "vi" },
  { code: "zh", name: "简体中文", english: "Simplified Chinese", tag: "zh-CN" },
  { code: "zht", name: "繁體中文", english: "Traditional Chinese", tag: "zh-TW" },
] as const

type Table = Record<string, string>
type Params = Record<string, string | number | undefined>

const loaders: Record<Exclude<Locale, "en">, () => Promise<{ default: Table }>> = {
  ar: () => import("./locales/ar"),
  bn: () => import("./locales/bn"),
  br: () => import("./locales/br"),
  bs: () => import("./locales/bs"),
  da: () => import("./locales/da"),
  de: () => import("./locales/de"),
  el: () => import("./locales/el"),
  es: () => import("./locales/es"),
  fr: () => import("./locales/fr"),
  it: () => import("./locales/it"),
  ja: () => import("./locales/ja"),
  ko: () => import("./locales/ko"),
  no: () => import("./locales/no"),
  pl: () => import("./locales/pl"),
  ru: () => import("./locales/ru"),
  th: () => import("./locales/th"),
  tr: () => import("./locales/tr"),
  uk: () => import("./locales/uk"),
  vi: () => import("./locales/vi"),
  zh: () => import("./locales/zh"),
  zht: () => import("./locales/zht"),
}

const [current, setCurrent] = createSignal<{ locale: Locale; table: Table }>({ locale: "en", table: {} })

/** The language the interface is in now. */
export function locale() {
  return current().locale
}

/** The BCP 47 tag of the current language, for `Intl` formatting. */
export function tag() {
  return LOCALES.find((item) => item.code === current().locale)?.tag ?? "en"
}

/** Switches the interface language; an unknown code means English. */
export async function setLocale(code: string) {
  const known = LOCALES.find((item) => item.code === code)?.code ?? "en"
  if (known === "en") return setCurrent({ locale: "en", table: {} })
  const table = await loaders[known]()
    .then((module) => module.default)
    .catch(() => ({}))
  setCurrent({ locale: known, table })
}

/**
 * The language of the system, from `LC_ALL`, `LC_MESSAGES` or `LANG` (or what `Intl` reports, as on Windows).
 * Portuguese from Portugal still gets the Brazilian translation, the only Portuguese one.
 */
export function detect(env: Record<string, string | undefined> = process.env): Locale {
  const raw = env.LC_ALL || env.LC_MESSAGES || env.LANG || Intl.DateTimeFormat().resolvedOptions().locale
  const value = (raw ?? "").toLowerCase().replace("_", "-").split(".")[0] ?? ""
  if (!value || value === "c" || value === "posix") return "en"
  if (value.startsWith("zh")) return /tw|hk|mo|hant/.test(value) ? "zht" : "zh"
  if (value.startsWith("pt")) return "br"
  if (value.startsWith("nb") || value.startsWith("nn")) return "no"
  const language = value.split("-")[0]
  return LOCALES.find((item) => item.code === language)?.code ?? "en"
}

/** The native name of a language, for lists and settings. */
export function languageName(code: Locale) {
  return LOCALES.find((item) => item.code === code)?.name ?? "English"
}

/** The language a setting asks for: "auto" (or nothing) follows the system. */
export function resolve(setting: unknown): Locale {
  if (typeof setting !== "string" || setting === "auto") return detect()
  return LOCALES.find((item) => item.code === setting)?.code ?? detect()
}

/** Translates English UI text. `{name}` in the text is filled from `params`. */
export function t(text: string, params?: Params) {
  const translated = current().table[key(text)] ?? text
  const out = params ? fill(translated, params) : translated
  // A pseudo-locale for finding text that is not translated yet: everything that went through t() is bracketed.
  return PSEUDO ? `⟦${out}⟧` : out
}

const PSEUDO = process.env.OPENWORK_PSEUDO_LOCALE === "1"

/** Picks the singular or the plural English text by `count`, then translates it; `{count}` is filled in. */
export function tn(count: number, one: string, other: string, params?: Params) {
  return t(count === 1 ? one : other, { count, ...params })
}

/** Marks English text for translation where it is defined; translate it with `t` where it is shown. */
export function msg(text: string) {
  return text
}

/** The key of an English text in the translation files: a short FNV-1a hash. */
export function key(text: string) {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36).padStart(7, "0")
}

function fill(text: string, params: Params) {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

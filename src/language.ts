export const languages = {
  en: 'English',
  zh: '简体中文',
  hi: 'हिन्दी',
  es: 'Español',
  ar: 'العربية',
  fr: 'Français',
  bn: 'বাংলা',
  pt: 'Português',
  id: 'Bahasa Indonesia',
  ur: 'اردو',
  ru: 'Русский',
  de: 'Deutsch',
  ja: '日本語',
  pcm: 'Naijá (Nigerian Pidgin)',
  arz: 'مصري (العربية المصرية)',
  mr: 'मराठी',
  vi: 'Tiếng Việt',
  te: 'తెలుగు',
  sw: 'Kiswahili',
  he: 'עברית',
} as const
export type Language = keyof typeof languages

export function isLanguage(code: unknown): code is Language {
  return typeof code === 'string' && Object.hasOwn(languages, code)
}

const preference = 'haultick.language'
function initialLanguage(): Language {
  try {
    if (typeof window === 'undefined') return 'en'
    const code = window.localStorage.getItem(preference)
    if (isLanguage(code)) return code
  } catch { /* Storage unavailable. English is always built in. */ }
  return 'en'
}

export let language = initialLanguage()
const formats: Partial<Record<Language, string>> = { en: 'en-US', zh: 'zh-CN', arz: 'ar-EG', pcm: 'en-NG' }
export const locale = () => formats[language] ?? language
export const rtl = () => ['ar', 'ur', 'arz', 'he'].includes(language)

export function setLanguage(code: Language) {
  localStorage.setItem(preference, code)
  language = code
}

import { language, locale } from './language'

// Only UI literals and app-defined enum labels go through this lookup.
// User names, notes, identifiers and the stored option values stay unchanged.
const files = import.meta.glob<string>('./locales/*.txt', { eager: true, query: '?raw', import: 'default' })
const keys = files['./locales/en.txt'].trim().toLowerCase().split(/\r?\n/)
const catalogs = new Map<string, Map<string, string>>()
function catalog() {
  if (!catalogs.has(language)) {
    const lines = files['./locales/' + language + '.txt'].trim().split(/\r?\n/)
    catalogs.set(language, new Map(keys.map((key, index) => [key, lines[index]])))
  }
  return catalogs.get(language)!
}
const edges = /^([\s·.,:;!()\/…–—•+?−=→×↑↓%]*)(.*?)([\s·.,:;!()\/…–—•+?−=→×↑↓%]*)$/u

export function tr(text: string) {
  if (!text || language === 'en') return text
  const parts = edges.exec(text.replace(/\s+/g, ' '))
  if (!parts) return text
  const [, before, body, after] = parts
  const key = body.toLowerCase()
  const translated = catalog().get(key)
  if (!translated) return text
  const end = ['ja', 'zh'].includes(language) ? after.replace('.', '。').replace('?', '？')
    : ['ar', 'arz', 'ur'].includes(language) ? after.replace('?', '؟') : after
  return before + translated + (['ja', 'zh'].includes(language) && translated.includes('（') ? end.replace(')', '）') : end)
}

const monthNames = new Map<string, string[]>()
export function monthsOfYear() {
  let names = monthNames.get(language)
  if (!names) {
    const formatter = new Intl.DateTimeFormat(locale(), { month: 'short' })
    names = Array.from({ length: 12 }, (_, index) => formatter.format(new Date(2020, index, 1)))
    monthNames.set(language, names)
  }
  return names
}

const dates = new Map<string, Intl.DateTimeFormat>()
export function showDate(iso: string) {
  let formatter = dates.get(language)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language === 'en' ? undefined : locale(), { day: 'numeric', month: 'short', year: 'numeric' })
    dates.set(language, formatter)
  }
  return formatter.format(new Date(iso + 'T12:00:00'))
}

export function translatedMessage(text: string) {
  if (language === 'en') return text
  const availability = /^(.* · [0-9-]{10} · )(Only )?(\d+)( .+)$/.exec(text)
  if (availability) return availability[1] + tr(availability[2] || '') + availability[3] + tr(availability[4])
  const update = /^Update v([\d.]+) (available|ready to install)$/.exec(text)
  if (update) return tr('Update v') + update[1] + ' ' + tr(update[2])
  if (text.startsWith('Downloading update…')) return tr('Downloading update') + text.slice(18)
  return tr(text)
}

export const categoryText = (value: string) => ['Electronics', 'Clothing', 'Home', 'Accessories', 'Collectibles', 'Uncategorized'].includes(value)
  ? tr(value) : value

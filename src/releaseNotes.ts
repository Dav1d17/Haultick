// GitHub's Atom feed supplies HTML. A release manifest can instead supply
// Markdown or a versioned list. Return only bounded text for React to display.
export type ReleaseInfo = {
  version: string
  releaseNotes?: string | { version: string; note: string | null }[] | null
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’',
}

function plainText(line: string) {
  return line
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (!code.startsWith('#')) return Object.hasOwn(entities, code) ? entities[code] : entity
      const n = Number(code.slice(1).replace(/^x/i, '0x'))
      return n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
    })
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*`]|__|~~/g, '')
    .replace(/(?:\s+by @[\w-]+ in )?https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function shorten(text: string) {
  const chars = Array.from(text)
  if (chars.length <= 96) return text
  const head = chars.slice(0, 95).join('')
  const space = head.lastIndexOf(' ')
  return (space > 60 ? head.slice(0, space) : head) + '…'
}

export function releaseHighlights({ version, releaseNotes }: ReleaseInfo): string[] {
  const notes = Array.isArray(releaseNotes)
    ? releaseNotes.find((entry) => entry?.version === version)?.note
    : releaseNotes
  if (typeof notes !== 'string') return []

  const lines = notes.slice(0, 16000)
    .replace(/<(script|style|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n## ')
    .replace(/<li\b[^>]*>\s*(?:<p>)?/gi, '\n- ')
    .replace(/<\/(?:li|p|h[1-6])>|<br\s*\/?>/gi, '\n')
    .split(/\r?\n/)
  const bullets = new Set<string>()
  const prose: string[] = []
  for (const line of lines) {
    const raw = line.trim()
    if (/^(?:#+\s*)?(?:windows x64|downloads?|installation|checksums?|assets|full changelog|new contributors)\s*:?\s*$/i.test(raw)) break
    if (raw.startsWith('#')) continue
    const marker = raw.match(/^(?:[-*+•]|\d+[.)])\s+/)
    const text = plainText(raw.slice(marker?.[0].length ?? 0))
    if (!text || /^(?:no content\.?|what.?s (?:new|changed|included):?|full changelog:.*)$/i.test(text)) continue
    if (/Haultick-(?:Setup|Portable)-|SHA256SUMS|\.blockmap|latest\.yml/i.test(text)) continue
    if (marker) bullets.add(shorten(text))
    else if (prose.length < 3) prose.push(...text.split(/(?<=[.!?])\s+/).slice(0, 3))
    if (bullets.size === 3) break
  }
  return bullets.size ? [...bullets] : [...new Set(prose.map(shorten))].slice(0, 3)
}

export function installedHighlights(changelog: string, version: string) {
  const section = changelog.split(/^## /m).find((entry) => entry.startsWith('[' + version + ']'))
  return releaseHighlights({ version, releaseNotes: section?.split('\n').slice(1).join('\n') })
}

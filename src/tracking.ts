// Order matters: match postal prefixes before generic courier lengths.
// These are hints, not a lookup. A batch can explicitly name a different carrier.
const carriers = [
  ['UPS', /^1Z[A-Z0-9]{16}$/, 'https://www.ups.com/track?tracknum='],
  ['USPS', /^(?:9\d{19}(?:\d{2})?|[A-Z]{2}\d{9}US)$/, 'https://tools.usps.com/go/TrackConfirmAction?tLabels='],
  ['Israel Post', /^[A-Z]{2}\d{9}IL$/, 'https://israelpost.co.il/en/itemtrace?itemcode='],
  ['FedEx', /^(?:\d{12}|\d{15}|\d{20}|\d{22})$/, 'https://www.fedex.com/fedextrack/?trknbr='],
  ['DHL', /^(?:\d{10}|J{1,2}D\d{10,20})$/, 'https://www.dhl.com/global-en/home/tracking.html?tracking-id='],
  ['Amazon', /^TBA\d{12}$/, 'https://track.amazon.com/tracking/'],
  ['Cainiao', /^(?:LP\d{10,20}|CN[A-Z]{2}\d{9,18})$/, 'https://global.cainiao.com/detail.htm?mailNoList='],
] as const

const fallback = '17TRACK'
export const carrierOptions = [...carriers.map(([name]) => name), fallback]

// Keep overrides readable in the existing Tracking / Note field and compatible
// with older profiles and exports. Only parse an explicit, known "Carrier: ID".
export function trackingInfo(input: unknown) {
  if (typeof input !== 'string' || input.length > 200 || /[\x00-\x1f\x7f]/.test(input)) return null
  const value = input.trim()
  const prefix = value.split(':', 1)[0].toLowerCase()
  const override = value.includes(':') ? carrierOptions.find((name) => name.toLowerCase() === prefix) : undefined
  const raw = override ? value.slice(override.length + 1).trim() : value
  if (!/^[a-zA-Z0-9]+(?:[ -][a-zA-Z0-9]+)*$/.test(raw)) return null

  const number = raw.replace(/[ -]/g, '').toUpperCase()
  if (number.length < 6 || number.length > 40 || number.replace(/\D/g, '').length < 5) return null
  const detected = carriers.find(([, pattern]) => pattern.test(number))
  // Never concatenate words in a free-form note and send them to a tracker.
  if (!detected && /[ -]/.test(raw) && /[A-Za-z]/.test(raw)) return null
  const carrier = override ? carriers.find(([name]) => name === override) : detected
  const encoded = encodeURIComponent(number)
  const base = carrier?.[2] ?? 'https://www.17track.net/en#nums='
  const url = base + encoded + (carrier?.[0] === 'Amazon' ? '?trackingId=' + encoded : '')
  if (new URL(url).protocol !== 'https:') return null
  return { number, override, carrier: carrier?.[0] ?? fallback, url }
}

export function trackingMatches(note: string | undefined, query: string) {
  if (!note) return false
  const q = query.trim().toLowerCase()
  return note.toLowerCase().includes(q) ||
    !!trackingInfo(note)?.number.includes(trackingInfo(q)?.number ?? q.toUpperCase())
}

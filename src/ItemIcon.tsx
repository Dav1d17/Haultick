import { tr } from './i18n'
import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'

const presets = ['🎧', '📱', '🔌', '💻', '📷', '🎮', '👟', '👕', '🧢', '👜', '⌚', '💍', '🧸', '📚', '🪴', '💡', '🎨', '🛠️', '📦', '⭐']

export function ItemIcon({ item }: { item: { icon?: string; baseName: string } }) {
  const { icon, baseName } = item
  const initial = Array.from(baseName.trim())[0] || '?'
  return <span aria-hidden="true" className={'itemIcon' + (icon ? ' customIcon' : '')}
    data-tone={initial.codePointAt(0)! % 5}>
    {icon?.startsWith('data:') ? <img src={icon} alt="" /> : icon || initial.toUpperCase()}
  </span>
}

// Store a thumbnail, never a file path or the original photo with its metadata.
async function thumbnail(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error('Choose a PNG, JPEG or WebP image up to 8 MB.')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 80
    const side = Math.min(image.width, image.height)
    canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2,
      side, side, 0, 0, 80, 80)
    const result = canvas.toDataURL('image/webp', 0.83)
    if (!result.startsWith('data:image/webp;base64,') || result.length > 16000)
      throw Error('Try a smaller image.')
    return result
  } finally {
    image.close()
  }
}

export function IconPicker({ name, icon, change, busy, setBusy }: {
  name: string; icon: string; change: (value: string) => void
  busy: boolean; setBusy: (value: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, warn] = useState('')
  return <details className="full iconPicker">
    <summary>
      <ItemIcon item={{ icon, baseName: name }} />
      {tr("Item icon ")}<span>{icon ? tr('Change icon') : tr('Choose or upload')}</span>
    </summary>
    <div className="presets">
      {presets.map(value => <button key={value} type="button" disabled={busy}
        aria-pressed={icon === value} onClick={() => { warn(''); change(value) }}>{value}</button>)}
    </div>
    <input ref={input} type="file" hidden aria-label={tr("Item image")} accept="image/png,image/jpeg,image/webp"
      onChange={async e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        warn('')
        setBusy(true)
        try { change(await thumbnail(file)) }
        catch (err) { warn(err instanceof DOMException ? tr('Could not read this image.') : tr((err as Error).message)) }
        finally { setBusy(false) }
      }} />
    <div className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus />{busy ? tr('Loading…') : tr('Upload image')}
      </button>
      {icon && <button type="button" disabled={busy} onClick={() => { warn(''); change('') }}>{tr("Remove icon")}</button>}
    </div>
    <small>{tr("PNG, JPEG or WebP up to 8 MB. A square thumbnail stays with your inventory.")}</small>
    {error && <p role="alert" className="negative">{error}</p>}
  </details>
}

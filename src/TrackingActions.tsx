import { useEffect, useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { api } from './storage'
import { carrierOptions, trackingInfo } from './tracking'

type Props = { value: string; onChange?: (value: string) => void }

export function TrackingActions({ value, onChange }: Props) {
  const info = trackingInfo(value)
  const [status, setStatus] = useState('')
  useEffect(() => setStatus(''), [value])
  if (!value.trim()) return null

  async function copy() {
    try {
      await navigator.clipboard.writeText(info?.number ?? value)
      setStatus('Copied')
    } catch {
      setStatus('Could not copy. Select the text to copy it manually.')
    }
  }

  async function track() {
    if (!info) return
    setStatus('')
    try {
      if (await api?.trackPackage(value)) return
    } catch {
      // Never include the tracking number or URL in error messages.
    }
    setStatus('Could not open your browser. Copy the number to track it manually.')
  }

  return (
    <div className="trackingActions full" dir="ltr">
      {!onChange && (
        <bdi className="selectable" dir={info ? 'ltr' : 'auto'}>
          {info?.number ?? value}
        </bdi>
      )}
      {info && (onChange ? (
        <select
          className="carrier"
          aria-label="Tracking carrier"
          value={info.override ?? ''}
          onChange={(event) => {
            const name = event.target.value
            onChange(name ? name + ': ' + info.number : info.number)
          }}
        >
          <option value="">Auto{!info.override && ' · ' + info.carrier}</option>
          {carrierOptions.map((name) => <option key={name}>{name}</option>)}
        </select>
      ) : (
        <span className="badge transit">{info.carrier}</span>
      ))}
      <button type="button" className="link" onClick={copy}>
        <Copy /> Copy
      </button>
      {info ? (
        <button
          type="button"
          className="link"
          title={'Open ' + info.carrier + ' in your browser with ' + info.number}
          onClick={track}
        >
          <ExternalLink /> Track Package
        </button>
      ) : onChange && (
        <small>For tracking, enter just the number. Use Notes for other details.</small>
      )}
      <span role="status">{status}</span>
    </div>
  )
}

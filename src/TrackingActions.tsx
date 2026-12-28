import { tr } from './i18n'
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
      setStatus(tr('Copied'))
    } catch {
      setStatus(tr('Could not copy. Select the text to copy it manually.'))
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
    setStatus(tr('Could not open your browser. Copy the number to track it manually.'))
  }

  return (
    <div className="trackingActions full">
      {!onChange && (
        <bdi className="selectable" dir={info ? 'ltr' : 'auto'}>
          {info?.number ?? value}
        </bdi>
      )}
      {info && (onChange ? (
        <select
          className="carrier"
          aria-label={tr("Tracking carrier")}
          value={info.override ?? ''}
          onChange={(event) => {
            const name = event.target.value
            onChange(name ? name + ': ' + info.number : info.number)
          }}
        >
          <option value="">{tr("Auto")}{!info.override && ' · ' + info.carrier}</option>
          {carrierOptions.map((name) => <option key={name}>{name}</option>)}
        </select>
      ) : (
        <span className="badge transit">{info.carrier}</span>
      ))}
      <button type="button" className="link" onClick={copy}>
        <Copy />{tr(" Copy")}
      </button>
      {info ? (
        <button
          type="button"
          className="link"
          title={tr('Open ') + info.carrier + tr(' in your browser with ') + info.number}
          onClick={track}
        >
          <ExternalLink />{tr(" Track Package")}
        </button>
      ) : onChange && (
        <small>{tr("For tracking, enter just the number. Use Notes for other details.")}</small>
      )}
      <span role="status">{status}</span>
    </div>
  )
}

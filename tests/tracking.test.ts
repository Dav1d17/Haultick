import assert from 'node:assert/strict'
import test from 'node:test'
import { carrierOptions, trackingInfo } from '../src/tracking'
import { isSafeHttpsUrl } from '../desktop/security'

test('Common tracking formats resolve locally to official HTTPS destinations', () => {
  for (const [id, carrier, host] of [
    ['1Z999AA10123456784', 'UPS', 'www.ups.com'],
    ['123456789012', 'FedEx', 'www.fedex.com'],
    ['123456789012345', 'FedEx', 'www.fedex.com'],
    ['9400111899223856928499', 'USPS', 'tools.usps.com'],
    ['EC123456789US', 'USPS', 'tools.usps.com'],
    ['1234567890', 'DHL', 'www.dhl.com'],
    ['JD014600006281234567', 'DHL', 'www.dhl.com'],
    ['TBA123456789012', 'Amazon', 'track.amazon.com'],
    ['LP00123456789012', 'Cainiao', 'global.cainiao.com'],
    ['RR123456789IL', 'Israel Post', 'israelpost.co.il'],
  ]) {
    const result = trackingInfo(id.toLowerCase())
    assert.ok(result, id)
    assert.equal(result.carrier, carrier)
    assert.equal(result.number, id)
    const url = new URL(result.url)
    assert.equal(url.protocol, 'https:')
    assert.equal(url.hostname, host)
    assert.ok(url.href.includes(encodeURIComponent(id)))
  }
})

test('Normalize scanner formatting, preserve leading zeros and encode a single fallback ID', () => {
  assert.equal(trackingInfo(' 1z 999 aa1-01 2345 6784 ')?.url,
    'https://www.ups.com/track?tracknum=1Z999AA10123456784')
  assert.equal(trackingInfo('001 234 567 890')?.url,
    'https://www.fedex.com/fedextrack/?trknbr=001234567890')
  const unknown = 'ZZ000012345XY'
  assert.equal(trackingInfo(unknown)?.url, 'https://www.17track.net/en#nums=' + encodeURIComponent(unknown))
})

test('Manual carrier selection overrides ambiguous lengths without becoming part of the ID', () => {
  const id = '9400111899223856928499'
  assert.equal(trackingInfo(id)?.carrier, 'USPS')
  assert.equal(trackingInfo('FedEx: ' + id)?.url, 'https://www.fedex.com/fedextrack/?trknbr=' + id)
  assert.equal(trackingInfo('17TRACK: ' + id)?.url, 'https://www.17track.net/en#nums=' + id)
  for (const name of carrierOptions) {
    const result = trackingInfo(name + ': ' + id)
    assert.equal(result?.number, id)
    assert.equal(result?.carrier, name)
    assert.equal(new URL(result.url).protocol, 'https:')
    assert.equal(isSafeHttpsUrl(result.url), null, 'ordinary external links remain GitHub-only')
  }
})

test('Notes, URLs, control characters and injected query parameters cannot open a tracker', () => {
  for (const value of [
    undefined, null, 12345678, {}, [], '', '123', 'not a tracking number', 'לקוח 12345678',
    'Call me 1234567890', '1234567890 leave at door', 'A'.repeat(40) + '12345',
    'https://example.org/123456', 'http://track.amazon.com/123456', 'file:///123456',
    'javascript:alert(123456)', 'UPS: //example.com/123456', 'UPS: FedEx: 1234567890',
    'UPS: 123456?redirect=bad', '123456#other', '123456&next=1', '123456%26malicious',
    '123456\r\n', '1234\t5678', '1234\u202e5678', '1234\0' + '5678',
  ]) assert.equal(trackingInfo(value), null, String(value))
})

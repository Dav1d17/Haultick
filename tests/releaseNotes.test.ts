import assert from 'node:assert/strict'
import test from 'node:test'
import { installedHighlights, releaseHighlights, type ReleaseInfo } from '../src/releaseNotes'

const highlights = (releaseNotes: ReleaseInfo['releaseNotes']) =>
  releaseHighlights({ version: '1.2.0', releaseNotes })

test('Read concise text from GitHub HTML without embedding links, markup or file lists', () => {
  assert.deepEqual(highlights(`
    <h2>What’s changed</h2>
    <ul><li><strong>Faster</strong> search &amp; sorting</li>
    <li><p>See <a href="https://example.org">stock alerts</a> earlier</p></li></ul>
    <script>doSomething()</script>
    <h2>Windows x64</h2><ul><li>Download the new installer</li></ul>`),
    ['Faster search & sorting', 'See stock alerts earlier'])
})

test('Prefer up to three unique bullets over prose, with a limit on long entries', () => {
  const result = highlights('Welcome!\n- **One**\n- One\n* [Two](https://example.org)\n- ' +
    '🟢'.repeat(300) + '\n- Four')
  assert.deepEqual(result.slice(0, 2), ['One', 'Two'])
  assert.equal(result.length, 3)
  assert.equal(result[2], '🟢'.repeat(95) + '…')
  assert.deepEqual(highlights('* Faster search by @user in https://github.com/example/pull/1'), ['Faster search'])
})

test('Paragraph-only notes, empty bodies and per-version changelogs', () => {
  assert.deepEqual(highlights('<h2>Package tracking</h2><p>Track orders. Copy numbers.</p><h2>Windows x64</h2><p>Install here.</p>'),
    ['Track orders.', 'Copy numbers.'])
  for (const input of ['', undefined, null, 'No content.', '<img src="https://example.org">']) {
    assert.deepEqual(highlights(input), [])
  }
  assert.deepEqual(highlights([
    { version: '1.3.0', note: 'Wrong version' },
    { version: '1.2.0', note: '- New &#x1f4e6; labels' },
  ]), ['New 📦 labels'])
  assert.deepEqual(highlights([{ version: '1.1.0', note: 'Old feature' }]), [])
  const log = '## [1.2.0] - today\r\n- New\r\n## [1.1.0] - yesterday\r\n- Old'
  assert.deepEqual(installedHighlights(log, '1.2.0'), ['New'])
  assert.deepEqual(installedHighlights(log, '1.1.0'), ['Old'])
  assert.deepEqual(installedHighlights(log, '1.0.0'), [])
})

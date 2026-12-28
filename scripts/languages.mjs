import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'haultick-languages-'))
const dir = path.resolve('.smoke/languages')
fs.mkdirSync(dir, { recursive: true })
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const errors = []
let app, page
async function launch() {
  app = await _electron.launch({ args: ['--user-data-dir=' + profile, '.'], env })
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
  page = await app.firstWindow()
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(4500)
  await page.locator('h1').waitFor()
}
async function shot(name) {
  await page.waitForTimeout(220)
  await page.screenshot({ path: path.join(dir, name + '.png') })
  const overflow = await page.evaluate(() => [...document.querySelectorAll('main, header, dialog, .modalBody, .list, .workspace')]
    .filter(e => e.scrollWidth > e.clientWidth + 2).map(e => [e.className,e.scrollWidth - e.clientWidth]))
  if (overflow.length) errors.push([name,overflow])
}
try {
  await launch()
  await page.getByText('Try sample inventory').click()
  await page.locator('.sampleExit').waitFor()
  await page.locator('.gear').click()
  const codes = await page.locator('#language option').evaluateAll(options => options.map(o => o.value))
  assert.equal(codes.length, 20)
  for (const code of codes) {
    const lines = fs.readFileSync('src/locales/' + code + '.txt', 'utf8').trim().split(/\r?\n/)
    await page.selectOption('#language', code)
    assert.equal(await page.locator('nav button').first().innerText(), lines[1])
    assert.equal(await page.locator('html').getAttribute('dir'), ['ar','ur','he','arz'].includes(code) ? 'rtl' : 'ltr')
    await shot(code + '-settings')
    await page.keyboard.press('Escape')
    await page.locator('nav button').first().click()
    await shot(code + '-dashboard')
    await page.locator('nav button').last().click()
    await page.locator('.managementViews button').last().click()
    await shot(code + '-inventory')
    await page.locator('.managementViews button').nth(1).click()
    await shot(code + '-sales')
    await page.locator('.heading button.primary').click()
    await shot(code + '-form')
    const price = page.locator('#sale-price')
    const localized = { de:'26,2857', ru:'26,2857', vi:'26,2857', hi:'२६.२८५७', mr:'२६.२८५७', ar:'٢٦٫٢٨٥٧',
      arz:'٢٦٫٢٨٥٧', te:'౨౬.౨౮౫౭', bn:'২৬.২৮৫৭', ur:'۲۶٫۲۸۵۷', ja:'２６．２８５７' }
    await price.fill(localized[code] || '26.2857')
    assert.equal(await price.inputValue(), '26.285', code)
    await price.fill('')
    await page.keyboard.press('Escape')
    await page.locator('.gear').click()
    console.log(code, 'ok')
  }
  await app.close()
  await launch()
  await page.locator('.gear').click()
  assert.equal(await page.locator('#language').inputValue(), codes.at(-1))
  assert.deepEqual(errors, [])
  console.log('LANGUAGES_OK')
} finally {
  await app?.close()
  fs.rmSync(profile, {recursive:true,force:true})
}

// Actual localhost UI/backend/carriers; no response interception or Booking calls.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const directory = 'src/features/quotes/evidence/review-hardening/selection'
await fs.mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const bookings = []
  page.on('request', request => { if (request.url().includes('/shipments/bookings')) bookings.push(true) })
  await page.goto('http://127.0.0.1:5181/app/tao-van-don')
  const submit = page.getByRole('button', { name: 'Lấy báo giá mới' })
  const response = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/v1/quotes'))
  await submit.click()
  const first = await response
  assert.equal(first.status(), 201)
  const quote = await first.json()
  assert.ok(quote.attempts.every(a => !a.isMock))
  const select = page.getByRole('button', { name: 'Chọn dịch vụ' }).first()
  const selection = page.getByRole('heading', { name: 'Đã chọn dịch vụ' })
  await select.click(); await selection.waitFor()
  const address = page.locator('[id="sender.address"]'), original = await address.inputValue()
  await address.fill(`${original} `)
  await selection.waitFor({ state: 'detached' })
  await address.fill(original)
  assert.equal(await selection.count(), 0)
  await select.click(); await selection.waitFor()
  const next = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/v1/quotes'))
  await submit.click()
  await selection.waitFor({ state: 'detached' })
  const second = await next
  assert.equal(second.status(), 201)
  assert.equal(await selection.count(), 0)
  assert.equal(bookings.length, 0)
  await page.screenshot({ path: path.join(directory, 'selection-cleared.png'), fullPage: true })
  const proof = { checkedAt: new Date().toISOString(), source: 'Actual main route/backend/production carriers; designated localhost test USER',
    quoteIds: [quote.id, (await second.json()).id], editClearsSelection: true, revertDoesNotRestore: true,
    newQuoteClearsSelection: true, bookingRequests: bookings.length, expiryEvidence: 'QuotesRoute.selection.test.tsx controlled timer regression' }
  await fs.writeFile(path.join(directory, 'browser-result.json'), JSON.stringify(proof, null, 2))
  console.log(JSON.stringify(proof))
} finally { await browser.close() }

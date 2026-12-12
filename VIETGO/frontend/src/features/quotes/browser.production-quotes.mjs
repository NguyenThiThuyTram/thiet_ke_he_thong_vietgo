/* Real production carrier requests via main router/backend/DB; local test authentication only. */
/* global document, innerWidth */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const evidence = path.resolve(process.env.QUOTES_LIVE_EVIDENCE_DIR || 'src/features/quotes/evidence/production-live')
await fs.mkdir(evidence, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  const bookingRequests = []
  page.on('request', request => { if (request.url().includes('/shipments/bookings')) bookingRequests.push(true) })
  await page.goto('http://127.0.0.1:5181/app/tao-van-don')
  await page.getByRole('heading', { name: 'Tạo vận đơn · Tra cứu cước' }).waitFor()
  assert.equal(await page.locator('[id="parcel.weightGrams"]').inputValue(), '500')
  assert.equal(await page.locator('[id="parcel.declaredValue"]').inputValue(), '200000')
  if (process.env.QUOTES_RECEIVER_STREET) await page.locator('[id="receiver.address"]').fill(process.env.QUOTES_RECEIVER_STREET)
  await page.screenshot({ path: path.join(evidence, 'requested-form.png'), fullPage: true })
  const responsePromise = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/v1/quotes'))
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
  const response = await responsePromise
  assert.equal(response.status(), 201)
  const quote = await response.json()
  assert.ok(quote.attempts.every(a => !a.isMock))
  assert.equal(quote.attempts.find(a => a.carrier === 'GHN').status, 'SUCCESS')
  const expectBoth = process.env.QUOTES_EXPECT_BOTH === '1'
  assert.equal(quote.attempts.find(a => a.carrier === 'GHTK').status, expectBoth ? 'SUCCESS' : 'NO_SERVICE')
  if (expectBoth) assert.ok(['GHN', 'GHTK'].every(carrier => quote.rates.some(r => r.carrier === carrier && r.totalFee !== null && r.isAvailable)))
  await page.getByRole('heading', { name: 'Kết quả báo giá' }).waitFor()
  await page.screenshot({ path: path.join(evidence, 'requested-live-result.png'), fullPage: true })
  await page.getByRole('button', { name: 'Chọn dịch vụ' }).first().click()
  await page.getByRole('heading', { name: 'Đã chọn dịch vụ' }).waitFor()
  await page.screenshot({ path: path.join(evidence, 'selected-ghn-live.png'), fullPage: true })
  if (expectBoth) {
    await page.getByRole('button', { name: 'Chọn dịch vụ' }).nth(1).click()
    await page.screenshot({ path: path.join(evidence, 'selected-ghtk-live.png'), fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1)
    await page.screenshot({ path: path.join(evidence, 'two-carriers-mobile.png'), fullPage: true })
  }
  assert.equal(bookingRequests.length, 0)
  await fs.writeFile(path.join(evidence, 'browser-result.json'), JSON.stringify({ checkedAt: new Date().toISOString(),
    source: 'Production GHN/GHTK via main router and actual backend; JWT local test session, not Auth E2E',
    httpStatus: response.status(), quoteId: quote.id, attempts: quote.attempts,
    rates: quote.rates, bookingCreated: false, selectedRateId: quote.rates.find(r => r.carrier === 'GHN').id,
    selectionCallbacksChecked: expectBoth ? quote.rates.map(r => r.id) : [quote.rates.find(r => r.carrier === 'GHN').id] }, null, 2))
  console.log(JSON.stringify({ httpStatus: response.status(), quoteId: quote.id, attempts: quote.attempts.map(a => ({ carrier: a.carrier, status: a.status })),
    rates: quote.rates.map(r => ({ rateId: r.id, carrier: r.carrier, totalFee: r.totalFee })), callbackSelected: true, bookingCreated: false }))
} finally { await browser.close() }

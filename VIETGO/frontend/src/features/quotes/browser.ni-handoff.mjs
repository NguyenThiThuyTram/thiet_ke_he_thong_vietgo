// Main router + real Auth/Quotes/Booking/DB; existing Demo carriers, NOT Sandbox.
// No token/credential output, no carrier HTTP, no production shipment creation.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { randomBytes, randomUUID } from 'node:crypto'
import { pathToFileURL, URL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const directory = 'src/features/quotes/evidence/ni-handoff'
await fs.mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  let externalRequests = 0
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    if (['http:', 'https:'].includes(u.protocol) && u.hostname !== '127.0.0.1') { externalRequests++; return route.abort() }
    return route.continue()
  })
  const bookingBodies = []
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/shipments/bookings')) bookingBodies.push(JSON.parse(r.postData())) })
  const email = `ni-browser-${randomUUID()}@example.invalid`, password = randomBytes(20).toString('hex')
  await page.goto('http://127.0.0.1:5184/dang-ky')
  await page.locator('#auth-name').fill('NI synthetic browser USER')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await page.waitForURL('**/dang-nhap')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await page.waitForURL('**/app')
  await page.goto('http://127.0.0.1:5184/app/tao-van-don')
  const quoteResponse = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/quotes'))
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
  const qr = await quoteResponse; assert.equal(qr.status(), 201)
  const quote = await qr.json(); assert.ok(quote.attempts.every(a => a.isMock))
  await page.getByRole('button', { name: 'Chọn dịch vụ', exact: true }).first().waitFor()
  await page.screenshot({ path: path.join(directory, 'quotes-demo.png'), fullPage: true })
  assert.equal(bookingBodies.length, 0)
  await page.getByRole('button', { name: 'Chọn dịch vụ', exact: true }).first().click()
  await page.getByRole('button', { name: 'Xác nhận tạo vận đơn' }).waitFor()
  assert.equal(bookingBodies.length, 0)
  await page.reload()
  const confirm = page.getByRole('button', { name: 'Xác nhận tạo vận đơn' })
  await confirm.waitFor()
  assert.equal(bookingBodies.length, 0)
  await page.screenshot({ path: path.join(directory, 'booking-confirmation-demo.png'), fullPage: true })
  const bookingResponse = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/shipments/bookings'))
  await confirm.evaluate(button => { button.click(); button.click() })
  const br = await bookingResponse; assert.equal(br.status(), 201)
  const shipment = await br.json()
  await page.getByText('Đã tạo vận đơn mô phỏng', { exact: true }).waitFor()
  assert.equal(bookingBodies.length, 1)
  assert.equal(shipment.quoteRequestId, quote.id)
  assert.equal(shipment.rateId, bookingBodies[0].rateId)
  assert.ok(quote.rates.some(r => r.id === shipment.rateId && r.serviceCode === shipment.selectedRate.serviceCode))
  assert.match(shipment.carrierTrackingCode, /^DEMO-/)
  assert.equal(shipment.bookingStatus, 'SUCCESS')
  await page.screenshot({ path: path.join(directory, 'shipment-result-demo.png'), fullPage: true })
  const proof = { checkedAt: new Date().toISOString(), environment: 'ISOLATED_DEMO_NOT_SANDBOX',
    authentication: 'real UI register/login through Auth; no local USER broker', quoteId: quote.id, rateId: shipment.rateId,
    shipmentId: shipment.id, quoteStatus: qr.status(), bookingStatus: br.status(), serviceCode: shipment.selectedRate.serviceCode,
    carrierTrackingPrefix: 'DEMO-', bookingRequests: bookingBodies.length, noBookingBeforeConfirmation: true,
    handoffRestoredAfterReload: true, doubleClickSingleRequest: true, externalRequests, productionOrdersCreated: 0, sandboxCarrierVerified: false }
  assert.equal(externalRequests, 0)
  await fs.writeFile(path.join(directory, 'browser-result.json'), JSON.stringify(proof, null, 2))
  console.log(JSON.stringify(proof))
} finally { await browser.close() }

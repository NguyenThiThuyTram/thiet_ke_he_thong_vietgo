import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { randomBytes, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const input = JSON.parse(await fs.readFile(process.argv[2], 'utf8'))
const acceptance = process.argv.includes('--acceptance')
const directory = `src/features/quotes/evidence/${acceptance ? 'ni-acceptance' : 'ni-production'}`
await fs.mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', error => console.error(`Browser error: ${error.message}`))
  const email = `ni-live-${randomUUID()}@example.invalid`, password = randomBytes(20).toString('hex')
  let bookingRequests = 0
  await page.route('**/shipments/bookings', route => { bookingRequests++; return route.abort() })
  await page.goto('http://127.0.0.1:5185/dang-ky')
  await page.locator('#auth-name').fill('NI live quote reviewer')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await page.waitForURL('**/dang-nhap')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await page.waitForURL('**/app')
  await page.goto('http://127.0.0.1:5185/app/tao-van-don')
  await page.screenshot({ path: path.join(directory, 'initial-route.png'), fullPage: true })
  for (const side of ['sender', 'receiver']) {
    for (const key of ['name', 'phone', 'address', 'provinceCode', 'wardCode']) {
      const value = key === 'name' ? `NI ${side}` : key === 'phone' ? '0000000001' : input[side][key]
      await page.locator(`[id="${side}.${key}"]`).fill(value)
    }
  }
  for (const [key, value] of Object.entries({ weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10, declaredValue: '200000', description: 'Quần áo' })) {
    await page.locator(`[id="parcel.${key}"]`).fill(String(value))
  }
  await page.locator('[id="codAmount"]').fill('0')
  const pending = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/quotes'))
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
  const response = await pending; assert.equal(response.status(), 201)
  const quote = await response.json()
  const get = await page.request.get(`http://127.0.0.1:3025/api/v1/quotes/${quote.id}`, {
    headers: { Authorization: response.request().headers().authorization },
  })
  assert.equal(get.status(), 200)
  const restored = await get.json()
  assert.deepEqual(restored.rates.map(r => [r.id, r.totalFee]), quote.rates.map(r => [r.id, r.totalFee]))
  assert.equal(quote.attempts.length, 2); assert.ok(quote.attempts.every(a => !a.isMock && a.status === 'SUCCESS'))
  await page.getByRole('button', { name: acceptance ? 'Chỉ báo giá' : 'Chọn dịch vụ', exact: true }).first().waitFor()
  await page.screenshot({ path: path.join(directory, 'comparison-production.png'), fullPage: true, mask: [page.locator('input')] })
  const denials = []
  if (acceptance) {
    assert.ok(await page.getByRole('button', { name: 'Chỉ báo giá', exact: true }).isDisabled())
    assert.ok(await page.getByRole('button', { name: 'Chờ xác minh Sandbox', exact: true }).isDisabled())
    assert.ok(await page.getByText('Hiện chỉ hỗ trợ báo giá và so sánh cước', { exact: true }).count())
    for (const rate of quote.rates) {
      const denied = await page.request.post('http://127.0.0.1:3025/api/v1/shipments/bookings', {
        headers: { Authorization: response.request().headers().authorization }, data: { rateId: rate.id, bookingKey: randomUUID() },
      })
      assert.equal(denied.status(), 403); denials.push({ carrier: rate.carrier, status: denied.status() })
    }
    const tracking = await page.request.get('http://127.0.0.1:3025/api/v1/shipments/1/tracking')
    assert.equal(tracking.status(), 403)
  } else {
    await page.getByRole('button', { name: 'Chọn dịch vụ', exact: true }).first().click()
    await page.getByRole('button', { name: 'Xác nhận tạo vận đơn' }).waitFor()
    await page.screenshot({ path: path.join(directory, 'handoff-production-no-booking.png'), fullPage: true })
  }
  assert.equal(bookingRequests, 0)
  const proof = { checkedAt: new Date().toISOString(), environment: 'PRODUCTION_QUOTES_REAL_AUTH', quoteId: quote.id,
    rates: quote.rates.map(r => ({ id: r.id, carrier: r.carrier, totalFee: r.totalFee, serviceCode: r.serviceCode, expiresAt: r.expiresAt })),
    attempts: quote.attempts.map(a => ({ carrier: a.carrier, status: a.status, isMock: a.isMock })),
    quoteStatus: response.status(), getStatus: get.status(), getMatchesPost: true, bookingRequests,
    acceptanceMode: acceptance, directBookingAttemptsRejectedByLocalBackend: denials,
    bookingStoppedBeforeConfirmation: true, persistence: 'VERIFY_SEPARATELY' }
  await fs.writeFile(path.join(directory, 'browser-result.json'), JSON.stringify(proof, null, 2)); console.log(JSON.stringify(proof))
} finally { await browser.close() }

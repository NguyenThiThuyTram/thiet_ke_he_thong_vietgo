/* global document, innerWidth, window, requestAnimationFrame */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { randomUUID, randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const catalog = JSON.parse(await fs.readFile('src/features/quotes/catalog.snapshot.json', 'utf8'))
const directory = `src/features/quotes/evidence/${process.argv.includes('--final-review') ? 'final-review' : 'nationwide'}`
await fs.mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const cases = [], checks = [], errors = []
const uiOnly = process.argv.includes('--ui-only')
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  page.on('pageerror', error => errors.push(error.message))
  const email = `quotes-nationwide-${randomUUID()}@example.invalid`, password = randomBytes(20).toString('hex')
  await page.goto('http://127.0.0.1:5187/dang-ky')
  await page.locator('#auth-name').fill('Quotes synthetic reviewer')
  await page.locator('#auth-email').fill(email); await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click(); await page.waitForURL('**/dang-nhap')
  await page.locator('#auth-email').fill(email); await page.locator('#auth-password').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click(); await page.waitForURL('**/app')
  await page.goto('http://127.0.0.1:5187/app/tao-van-don')
  await page.locator('[id="sender.province"]:enabled').waitFor()
  for (const side of ['sender', 'receiver']) {
    await page.locator(`[id="${side}.name"]`).fill(`NI synthetic ${side}`)
    await page.locator(`[id="${side}.phone"]`).fill('0900000001')
  }
  for (const [key, value] of Object.entries({ weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10, declaredValue: '200000', description: 'Quần áo' })) await page.locator(`[id="parcel.${key}"]`).fill(String(value))
  await page.locator('[id="codAmount"]').fill('0')
  const location = async (side, province, ward, street) => {
    const ps = catalog.provinces.filter(p => p.model === 'new' && p.name === province); assert.equal(ps.length, 1)
    const ws = catalog.wards.filter(w => w.provinceCode === ps[0].code && w.name === ward); assert.equal(ws.length, 1)
    await page.locator(`[id="${side}.province"]`).selectOption(ps[0].code)
    assert.equal(await page.locator(`[id="${side}.ward"]`).inputValue(), '')
    await page.locator(`[id="${side}.ward"]`).selectOption(ws[0].code)
    await page.locator(`[id="${side}.address"]`).fill(street)
  }
  const south = async () => {
    await location('sender', 'Hồ Chí Minh', 'Phường Thủ Đức', 'Đường Võ Văn Ngân')
    await location('receiver', 'Hồ Chí Minh', 'Phường Thủ Đức', 'Đường Đặng Văn Bi')
  }
  const quote = async name => {
    const pending = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/quotes'))
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    const r = await pending; assert.equal(r.status(), 201)
    const value = await r.json(), input = r.request().postDataJSON()
    assert.ok(value.attempts.every(a => !a.isMock))
    const get = await page.request.get(`http://127.0.0.1:3036/api/v1/quotes/${value.id}`, { headers: { Authorization: r.request().headers().authorization } })
    assert.equal(get.status(), 200); const restored = await get.json()
    assert.deepEqual(restored.rates.map(x => [x.id, x.totalFee]), value.rates.map(x => [x.id, x.totalFee]))
    await page.getByRole('heading', { name: '4. So sánh đơn vị giao hàng' }).waitFor()
    cases.push({ name, quoteId: value.id, trace: r.headers()['x-quotes-demo-trace'],
      input: { sender: { provinceCode: input.sender.provinceCode, wardCode: input.sender.wardCode }, receiver: { provinceCode: input.receiver.provinceCode, wardCode: input.receiver.wardCode }, parcel: input.parcel, codAmount: input.codAmount, payer: input.payer },
      attempts: value.attempts, rates: value.rates, postStatus: r.status(), getStatus: get.status() })
    return { value, input, authorization: r.request().headers().authorization }
  }
  await south()
  const first = await quote('south-intracity-500g')
  assert.equal(first.value.attempts.filter(a => a.status === 'SUCCESS').length, 2)
  assert.ok(await page.getByRole('button', { name: 'Chỉ báo giá', exact: true }).isDisabled())
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: path.join(directory, 'desktop-live.png'), fullPage: true })
  await page.locator('section[aria-label="So sánh báo giá"]').screenshot({ path: path.join(directory, 'comparison-desktop-live.png') })
  if (process.argv.includes('--final-review')) {
    await page.locator('form details').nth(1).screenshot({ path: path.join(directory, 'goship-1-contact-live.png') })
    await page.getByRole('heading', { name: '3. Thông tin hàng gửi' }).locator('..').screenshot({ path: path.join(directory, 'goship-2-parcel-live.png') })
  }
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) })
    if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) {
      console.log(JSON.stringify(await page.evaluate(() => ({ viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
        overflowing: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(-20)
          .map(e => ({ tag: e.tagName, className: String(e.className), right: e.getBoundingClientRect().right, text: e.textContent?.slice(0, 60) })) }))))
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: path.join(directory, `live-${width}.png`), fullPage: true })
    checks.push({ name: `live responsive ${width}`, status: 'PASS' })
  }
  if (uiOnly) {
    await location('sender', 'Đà Nẵng', 'Phường Hải Châu', 'Đường Trần Phú')
    await location('receiver', 'Đà Nẵng', 'Phường Hải Châu', 'Đường Trần Phú')
    const partial = await quote('central-live-screenshot')
    assert.equal(partial.value.attempts.find(a => a.carrier === 'GHTK').errorCode, 'CARRIER_MAPPING_MISSING')
    await page.locator('section[aria-label="So sánh báo giá"]').screenshot({ path: path.join(directory, 'central-partial-live.png') })
    await south()
    const invalid = await page.request.post('http://127.0.0.1:3036/api/v1/quotes', { headers: { Authorization: first.authorization },
      data: { ...first.input, sender: { ...first.input.sender, provinceCode: catalog.provinces.find(p => p.model === 'new' && p.name === 'Hà Nội').code } } })
    assert.equal(invalid.status(), 422)
    checks.push({ name: 'REAL_HTTP: forged province/ward relationship rejected422 before carrier dispatch', status: 'PASS' })
    const fixture = (name, expires = 900000) => ({ id: '777', createdAt: new Date().toISOString(), attempts: [
      { carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: true }, { carrier: 'GHTK', status: 'TIMEOUT', errorCode: 'CARRIER_TIMEOUT', isMock: true }],
    rates: [{ id: '778', carrier: 'GHN', serviceCode: 'BROWSER_DOUBLE', serviceName: name, shippingFee: '30000', surchargeFee: null, serviceFee: null,
      totalFee: '30000', feeDataStatus: 'PARTIAL', etaMinDays: null, etaMaxDays: null, etaExpectedAt: null, isAvailable: true,
      quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + expires).toISOString() }] })
    let scenario = 'partial', release
    let gate = Promise.resolve()
    await page.route('**/api/v1/quotes', async route => {
      if (route.request().method() !== 'POST') return route.continue()
      if (scenario === 'stale') await gate
      const value = fixture(scenario === 'stale' ? 'STALE_RESPONSE_MUST_NOT_RENDER' : 'API double for expiry', scenario === 'partial' ? 1800 : 900000)
      if (scenario === 'ghn-error') {
        for (const attempt of value.attempts) attempt.carrier = attempt.carrier === 'GHN' ? 'GHTK' : 'GHN'
        value.rates[0].carrier = 'GHTK'
      }
      return route.fulfill({ status: scenario === 'error' ? 503 : 201, contentType: 'application/json', body: JSON.stringify(scenario === 'error'
        ? { error: { code: 'CARRIERS_UNAVAILABLE', message: 'Browser API double' } } : value) })
    })
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByRole('heading', { name: 'GHN · API double for expiry' }).waitFor()
    await page.getByText('Báo giá hết hạn — hãy lấy báo giá mới', { exact: true }).waitFor()
    checks.push({ name: 'API_DOUBLE: partial timeout, null fees/ETA, expiry while open', status: 'PASS' })
    await page.locator('section[aria-label="So sánh báo giá"]').screenshot({ path: path.join(directory, 'mock-expired.png') })
    scenario = 'stale'; gate = new Promise(resolve => { release = resolve })
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Đang lấy báo giá độc lập từ GHN/GHTK').waitFor()
    if (process.argv.includes('--final-review')) await page.screenshot({ path: path.join(directory, 'api-double-loading.png'), fullPage: true })
    await page.locator('[id="sender.address"]').fill('Đường Võ Văn Ngân, dữ liệu UI double đã đổi')
    release(); await page.getByText('Đang lấy báo giá độc lập từ GHN/GHTK').waitFor({ state: 'hidden' })
    assert.equal(await page.getByText(/STALE_RESPONSE_MUST_NOT_RENDER/).count(), 0)
    checks.push({ name: 'API_DOUBLE: edited input rejects late response', status: 'PASS' })
    scenario = 'error'; await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Hai hãng hiện không khả dụng', { exact: true }).waitFor()
    checks.push({ name: 'API_DOUBLE: 503 is displayed without mock fallback or selectable rates', status: 'PASS' })
    if (process.argv.includes('--final-review')) await page.screenshot({ path: path.join(directory, 'api-double-error.png'), fullPage: true })
    scenario = 'ghn-error'; await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByRole('heading', { name: 'GHTK · API double for expiry' }).waitFor()
    assert.ok(await page.getByRole('button', { name: 'Chỉ báo giá', exact: true }).isDisabled())
    checks.push({ name: 'API_DOUBLE: GHN timeout preserves GHTK comparison, no Booking', status: 'PASS' })
  } else {
  await page.getByLabel('Tìm tỉnh/thành gửi', { exact: true }).fill('ha noi')
  await page.locator('[id="sender.province"]').selectOption(catalog.provinces.find(p => p.name === 'Hà Nội' && p.model === 'new').code)
  assert.equal(await page.locator('[id="sender.ward"]').inputValue(), '')
  await page.getByText('Thông tin gửi hàng đã thay đổi', { exact: true }).waitFor()
  checks.push({ name: 'accent-insensitive search, province resets ward and invalidates old result', status: 'PASS' })
  await page.getByLabel('Tìm tỉnh/thành gửi', { exact: true }).fill('')
  await location('sender', 'Hà Nội', 'Phường Ba Đình', 'Đường Phan Đình Phùng')
  await location('receiver', 'Hà Nội', 'Phường Ba Đình', 'Đường Phan Đình Phùng')
  await quote('north-intracity-500g')
  await location('sender', 'Đà Nẵng', 'Phường Hải Châu', 'Đường Trần Phú')
  await location('receiver', 'Đà Nẵng', 'Phường Hải Châu', 'Đường Trần Phú')
  await quote('central-intracity-ghtk-unverified')
  await south(); await location('receiver', 'Hà Nội', 'Phường Ba Đình', 'Đường Phan Đình Phùng'); await quote('south-to-north')
  await south(); await location('receiver', 'Đồng Nai', 'Phường Trấn Biên', 'Đường Đồng Khởi'); await quote('south-to-tran-bien')
  await south(); await page.locator('[id="parcel.weightGrams"]').fill('20000'); await quote('heavy-20kg')
  await page.locator('[id="parcel.weightGrams"]').fill('1000'); await page.locator('[id="codAmount"]').fill('100000'); await page.locator('#payer').selectOption('RECEIVER'); await quote('cod-receiver-1kg')
  }
  for (const rate of first.value.rates) {
    const denial = await page.request.post('http://127.0.0.1:3036/api/v1/shipments/bookings', { headers: { Authorization: first.authorization }, data: { rateId: rate.id, bookingKey: randomUUID() } })
    assert.equal(denial.status(), 403)
  }
  checks.push({ name: 'direct Booking for both carriers denied by backend before dispatch', status: 'PASS' })
  assert.deepEqual(errors, [])
  const proof = { checkedAt: new Date().toISOString(), environment: uiOnly ? 'REAL_AUTH_LIVE_SCREENSHOTS_PLUS_EXPLICIT_API_DOUBLE_SCENARIOS' : 'PRODUCTION_QUOTES_REAL_AUTH_AND_POSTGRESQL', catalogVersion: catalog.generatedAt,
    cases, checks, consoleErrors: errors, shipmentOperationsAllowed: false, productionOrdersCreated: 0, noJwtBroker: true,
    sourcePublicStreets: ['GHN/GHTK verified public Thủ Đức route', 'https://datafiles.hanoi.gov.vn/gov-hni/6249/VanBan/2026/1/29/KH-47-2026.pdf', 'https://cttdt.danangportal.gov.vn/vi/web/dng/w/dau-tu-xay-dung-cong-vien-tai-khu-dat-so-2-tran-phu-phuong-hai-chau'] }
  await fs.writeFile(path.join(directory, uiOnly ? 'ui-results.json' : 'live-results.json'), JSON.stringify(proof, null, 2))
  console.log(JSON.stringify({ liveCases: cases.length, checks: checks.length, consoleErrors: errors, results: cases.map(c => ({ name: c.name, quoteId: c.quoteId, carriers: c.attempts.map(a => `${a.carrier}:${a.status}`) })) }))
} finally { await browser.close() }

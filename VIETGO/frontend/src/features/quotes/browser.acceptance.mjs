/* Real Chrome acceptance, isolated mock-mode preview. No carrier API is simulated as live.
 * npm install --prefix <temporary-tools-dir> --no-save --package-lock=false playwright
 * $env:QUOTES_PLAYWRIGHT_PATH='<temporary-tools-dir>\node_modules\playwright'
 * node src/features/quotes/browser.acceptance.mjs
 */
/* global document, innerWidth */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { fileURLToPath, pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.QUOTES_PLAYWRIGHT_PATH ? pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href : 'playwright')
const base = process.env.QUOTES_PREVIEW_URL || 'http://127.0.0.1:5178/src/features/quotes/preview.html'
const evidence = process.env.QUOTES_EVIDENCE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'evidence')
const checks = []
const consoleErrors = []
let browser
async function fill(page) {
  for (const [id, value] of Object.entries({ 'sender.name': 'VietGo Test Sender', 'sender.phone': '0000000001', 'sender.address': 'Test pickup', 'sender.provinceCode': '79', 'sender.wardCode': '26734',
    'receiver.name': 'VietGo Test Receiver', 'receiver.phone': '0000000002', 'receiver.address': 'Test delivery', 'receiver.provinceCode': '01', 'receiver.wardCode': '00001', 'parcel.weightGrams': '500' })) {
    await page.locator(`[id="${id}"]`).fill(value)
  }
}
function fixture(scenario) {
  // Evaluated inside the browser at submit time so expiry is measured from actual rendering.
  return `import { ApiError } from '/src/services/api-client.ts';
export async function createQuote() {
  ${scenario === 'loading' ? 'await new Promise(resolve => setTimeout(resolve, 2200));' : ''}
  ${scenario === 'error' ? "throw new ApiError('http', 'Acceptance fixture: both carriers unavailable', 503);" : ''}
  const now = Date.now();
  const rate = {id:'42',carrier:'GHN',serviceCode:'TEST',serviceName:'Dịch vụ kiểm thử trình duyệt',shippingFee:'30000',surchargeFee:null,serviceFee:null,totalFee:'30000',feeDataStatus:'PARTIAL',etaMinDays:null,etaMaxDays:null,etaExpectedAt:null,isAvailable:${scenario === 'unavailable-rates' ? 'false' : 'true'},quotedAt:new Date(now).toISOString(),expiresAt:new Date(now+${scenario === 'expired' ? '1800' : '900000'}).toISOString()};
  return {id:'21',createdAt:new Date(now).toISOString(),attempts:[{carrier:'GHN',status:'${['empty', 'failed-no-service'].includes(scenario) ? 'NO_SERVICE' : 'SUCCESS'}',errorCode:null,isMock:true},{carrier:'GHTK',status:'${['empty', 'success-no-service'].includes(scenario) ? 'NO_SERVICE' : 'FAILED'}',errorCode:${['empty', 'success-no-service'].includes(scenario) ? 'null' : "'CARRIER_ERROR'"},isMock:true}],rates:${['empty', 'failed-no-service'].includes(scenario) ? '[]' : "[rate,{...rate,id:'43',serviceCode:'UNAVAILABLE',serviceName:'Dịch vụ không khả dụng',isAvailable:false,totalFee:null}]"}};
}
export async function getQuote() { throw new Error('Not used by browser fixture'); }`
}
async function pageFor(scenario, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 })
  page.on('pageerror', error => consoleErrors.push(error.message))
  if (scenario) await page.route('**/src/features/quotes/service.ts*', route => route.fulfill({ contentType: 'application/javascript', body: fixture(scenario) }))
  await page.goto(base, { waitUntil: 'networkidle' })
  assert.ok(await page.getByText('Mock / Demo', { exact: true }).count(), 'Acceptance runs only in explicit mock mode')
  // Keep screenshots self-describing; this labels the test work surface, not production UI.
  await page.evaluate((name) => {
    const note = document.createElement('p'); note.textContent = `BẰNG CHỨNG KIỂM THỬ · ${name || 'mock service có sẵn'} · Không phải carrier thật`;
    note.style.cssText = 'padding:12px;background:#fff3cd;color:#493b00;font:14px sans-serif'; document.body.prepend(note)
  }, scenario)
  return page
}
async function screenshot(page, file) { await page.screenshot({ path: path.join(evidence, file), fullPage: true }) }
async function check(name, run) { await run(); checks.push({ name, status: 'PASS' }); console.log(`PASS ${name}`) }
;(async () => {
  await fs.mkdir(evidence, { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  for (const width of [375, 768, 1440]) await check(`responsive ${width}px: no horizontal page overflow`, async () => {
    const page = await pageFor(null, width)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await screenshot(page, `form-${width}.png`); await page.close()
  })
  await check('browser validation focuses invalid input and does not display results', async () => {
    const page = await pageFor()
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Vui lòng nhập thông tin').first().waitFor()
    assert.equal(await page.locator('[aria-invalid="true"]').count(), 10)
    assert.equal(await page.getByRole('heading', { name: 'Kết quả báo giá' }).count(), 0)
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sender.name')
    await screenshot(page, 'validation.png'); await page.close()
  })
  await check('existing mock service submits and hands quoteId/rateId to Booking callback', async () => {
    const page = await pageFor(); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    const choose = page.getByRole('button', { name: 'Chọn dịch vụ' }); await choose.waitFor(); assert.ok(await choose.isEnabled()); await choose.click()
    await page.getByText('Đã nhận callback chọn dịch vụ').waitFor(); assert.match(await page.getByRole('status').last().innerText(), /quoteId:.*rateId:/)
    await screenshot(page, 'booking-callback.png')
    await page.locator('[id="codAmount"]').fill('1'); assert.ok(await choose.isDisabled()); await page.close()
  })
  for (const width of [375, 768, 1440]) await check(`partial success, missing fees/ETA, unavailable rate disabled at ${width}px`, async () => {
    const page = await pageFor('partial', width); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Kết quả chưa đầy đủ').waitFor()
    assert.ok(await page.getByText('Chưa có dữ liệu ETA').count()); assert.ok(await page.getByText('Chưa có dữ liệu', { exact: true }).count())
    const choices = page.getByRole('button', { name: 'Chọn dịch vụ' }); assert.ok(await choices.nth(0).isEnabled()); assert.ok(await choices.nth(1).isDisabled())
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await screenshot(page, `partial-${width}.png`); await page.close()
  })
  await check('loading visible, submit disabled until request completes', async () => {
    const page = await pageFor('loading'); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Đang lấy báo giá độc lập từ GHN/GHTK').waitFor()
    assert.ok(await page.getByRole('button', { name: 'Đang lấy báo giá…' }).isDisabled())
    await screenshot(page, 'loading.png'); await page.getByText('Kết quả chưa đầy đủ').waitFor(); await page.close()
  })
  await check('quote expires while browser remains open; choice becomes disabled', async () => {
    const page = await pageFor('expired'); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    const choose = page.getByRole('button', { name: 'Chọn dịch vụ' }).first(); await choose.waitFor(); assert.ok(await choose.isEnabled())
    await page.getByText('Báo giá hết hạn — hãy lấy báo giá mới').first().waitFor(); assert.ok(await choose.isDisabled())
    await screenshot(page, 'expired.png')
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button => button.textContent === 'Chọn dịch vụ' && !button.disabled))
    await page.close()
  })
  await check('empty service result is distinct from carrier errors', async () => {
    const page = await pageFor('empty'); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Không có dịch vụ phù hợp', { exact: true }).waitFor(); assert.equal(await page.getByRole('button', { name: 'Chọn dịch vụ' }).count(), 0)
    await screenshot(page, 'no-service.png'); await page.close()
  })
  await check('503 error displayed, no selectable result or silent fallback', async () => {
    const page = await pageFor('error'); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Hai hãng hiện không khả dụng').waitFor(); assert.equal(await page.getByRole('button', { name: 'Chọn dịch vụ' }).count(), 0)
    await screenshot(page, 'carriers-error.png'); await page.close()
  })
  await check('whitespace-only contact rejected without requesting quote', async () => {
    const page = await pageFor(); await fill(page); await page.locator('[id="sender.name"]').fill('   ')
    await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByText('Vui lòng nhập nội dung, không chỉ khoảng trắng').waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Kết quả báo giá' }).count(), 0)
    await screenshot(page, 'whitespace-validation.png'); await page.close()
  })
  for (const scenario of ['success-no-service', 'failed-no-service', 'unavailable-rates']) await check(`review notice: ${scenario}`, async () => {
    const page = await pageFor(scenario); await fill(page); await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
    await page.getByRole('heading', { name: 'Kết quả báo giá' }).waitFor()
    const title = scenario === 'success-no-service' ? 'Chỉ một hãng có dịch vụ' : scenario === 'failed-no-service' ? 'Chưa có báo giá để chọn' : 'Không có báo giá khả dụng'
    await page.getByText(title, { exact: true }).waitFor()
    const choices = page.getByRole('button', { name: 'Chọn dịch vụ' })
    if (scenario === 'success-no-service') assert.ok(await choices.first().isEnabled())
    else { for (let i = 0; i < await choices.count(); i++) assert.ok(await choices.nth(i).isDisabled()); assert.equal(await page.getByText(/Bạn có thể chọn dịch vụ/).count(), 0) }
    assert.equal(await page.getByText(/GHN: SUCCESS|GHTK: FAILED|PARTIAL/).count(), 0)
    await screenshot(page, `${scenario}.png`); await page.close()
  })
  assert.deepEqual(consoleErrors, [])
  await fs.writeFile(path.join(evidence, 'browser-results.json'), JSON.stringify({ executedAt: new Date().toISOString(), browser: browser.version(), mode: 'mock preview; scenario service module intercepted only in browser test', checks, consoleErrors }, null, 2))
})().catch(async error => {
  console.error(error); process.exitCode = 1
  await fs.writeFile(path.join(evidence, 'browser-results.json'), JSON.stringify({ checks, error: error.message, consoleErrors }, null, 2))
}).finally(async () => { await browser?.close() })

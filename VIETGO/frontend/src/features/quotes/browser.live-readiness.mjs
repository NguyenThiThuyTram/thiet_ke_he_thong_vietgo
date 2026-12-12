/* Real main route + real unauthenticated backend. NO carrier mocks; not live quote acceptance. */
/* global document, innerWidth */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(pathToFileURL(path.join(process.env.QUOTES_PLAYWRIGHT_PATH, 'index.mjs')).href)
const evidence = path.resolve('src/features/quotes/evidence/live-integration')
await fs.mkdir(evidence, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const checks = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const responses = []
  page.on('response', response => { if (response.url().includes('/api/v1/quotes')) responses.push({ path: '/api/v1/quotes', status: response.status() }) })
  await page.goto('http://127.0.0.1:5179/app/tao-van-don')
  await page.getByRole('heading', { name: 'Tạo vận đơn · Tra cứu cước' }).waitFor()
  checks.push('Main router renders QuotesPage in api mode')
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
  await page.getByText('Vui lòng nhập thông tin', { exact: true }).first().waitFor()
  assert.equal(responses.length, 0)
  await page.screenshot({ path: path.join(evidence, 'main-validation-desktop.png'), fullPage: true })
  checks.push('Blank form validation prevents HTTP request')
  for (const [id, value] of Object.entries({ 'sender.name': 'Synthetic sender', 'sender.phone': '0000000001', 'sender.address': 'Synthetic pickup', 'sender.provinceCode': 'P1', 'sender.wardCode': 'W1',
    'receiver.name': 'Synthetic receiver', 'receiver.phone': '0000000002', 'receiver.address': 'Synthetic delivery', 'receiver.provinceCode': 'P2', 'receiver.wardCode': 'W2' })) await page.locator(`[id="${id}"]`).fill(value)
  const response = page.waitForResponse(r => r.url().includes('/api/v1/quotes'))
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).click()
  assert.equal((await response).status(), 401)
  await page.getByRole('button', { name: 'Lấy báo giá mới' }).waitFor({ state: 'visible' })
  await page.screenshot({ path: path.join(evidence, 'main-api-auth-required.png'), fullPage: true })
  checks.push('Real backend POST returns401 without JWT; no fallback rates')
  assert.equal(await page.getByRole('button', { name: 'Chọn dịch vụ' }).count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: path.join(evidence, 'main-mobile.png'), fullPage: true })
  checks.push('390px responsive main route has no horizontal overflow')
  await fs.writeFile(path.join(evidence, 'browser-results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), node: process.version,
    source: 'Main route and actual HTTP backend; no JWT session, no carrier request or mock response', checks, responses, liveQuotes: 'NOT_RUN' }, null, 2))
  console.log(JSON.stringify({ passed: checks.length, liveQuotes: 'NOT_RUN' }))
} finally { await browser.close() }

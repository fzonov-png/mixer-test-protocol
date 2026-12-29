import path from 'node:path'
import { launch, wait, BASE, SHOTS } from './e2e-lib.mjs'

const { browser, page, logs } = await launch({ width: 1440, height: 900 })
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.locator('button', { hasText: 'Карпов' }).first().click()
await page.waitForSelector('.app-shell')
await wait(600)

const shotEl = async (selector, name) => {
  const el = page.locator(selector).first()
  await el.scrollIntoViewIfNeeded()
  await wait(300)
  await el.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

await shotEl('.dash-bottom-grid', '60-dash-bottom-grid')

// Protocols tab detail modal (seed protocol #5 = 28.12)
await page.locator('.sidebar-nav button', { hasText: 'Протоколы' }).first().click()
await wait(500)
await page.locator('.protocol-table-row button', { hasText: 'Открыть' }).first().click()
await page.waitForSelector('.modal-card')
await wait(400)
await page.locator('.modal-card').screenshot({ path: path.join(SHOTS, '61-protocol-detail-desktop.png') })
await page.keyboard.press('Escape')
await wait(300)

// Analysis
await page.locator('.sidebar-nav button', { hasText: 'Анализ замеров' }).first().click()
await wait(800)
await shotEl('.analysis-kpis', '62-analysis-kpis')
await shotEl('.analysis-chart-grid', '63-analysis-charts-row1')
await shotEl('.analysis-chart-grid-even', '64-analysis-charts-row2')
await shotEl('.sensors-card', '65-analysis-sensors')
await shotEl('.analysis-bottom-grid', '66-analysis-bottom')

// Thresholds modal
await page.locator('.app-main button', { hasText: 'Пороги контроля' }).first().click()
await page.waitForSelector('.threshold-grid')
await wait(400)
await page.locator('.modal-card').screenshot({ path: path.join(SHOTS, '67-thresholds-modal-desktop.png') })
// validation check: crit below warn
const inputs = page.locator('.threshold-input input')
await inputs.nth(0).fill('90')
await wait(150)
await wait(400)
const errs = await page.locator('.modal-card .threshold-errors').allInnerTexts()
const saveDisabled = await page.locator('.modal-card button', { hasText: 'Сохранить пороги' }).isDisabled()
console.log('threshold validation errors:', JSON.stringify(errs), 'saveDisabled:', saveDisabled)
await page.locator('.modal-card').screenshot({ path: path.join(SHOTS, '68-thresholds-modal-error.png') })
// set a valid custom value and save
await inputs.nth(0).fill('72')
await wait(250)
await page.locator('.modal-card button', { hasText: 'Сохранить пороги' }).click()
await wait(700)
const open = await page.locator('.modal-card').count()
console.log('modal still open after save:', open)
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mixer-protocol-data-v1')).thresholds)
console.log('saved thresholds:', JSON.stringify(saved))

console.log('LOGS', logs)
await browser.close()

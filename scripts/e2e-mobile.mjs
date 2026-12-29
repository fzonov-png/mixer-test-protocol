import path from 'node:path'
import fs from 'node:fs'
import { launch, shot, overflowInfo, wait, BASE, SHOTS, DOWNLOADS } from './e2e-lib.mjs'

fs.mkdirSync(DOWNLOADS, { recursive: true })
const tag = (name) => path.join(SHOTS, `${name}.png`)
const { browser, page, logs } = await launch({ width: 390, height: 844, mobile: true })
const report = {}
const log = (...a) => console.log('•', ...a)

page.on('download', async (d) => {
  const file = path.join(DOWNLOADS, 'mobile-' + d.suggestedFilename())
  await d.saveAs(file)
  log('mobile download', d.suggestedFilename(), fs.statSync(file).size)
})

await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('text=Выберите инженера-испытателя')
await wait(300)
report.onboarding = await overflowInfo(page)
await shot(page, '40-mobile-onboarding')

await page.locator('button', { hasText: 'Карпов' }).first().click()
await page.waitForSelector('.app-shell')
await wait(700)
await shot(page, '41-mobile-dashboard')
report.dashboard = await overflowInfo(page)

const navs = [
  ['Замеры', 'measure'],
  ['Анализ', 'analysis'],
  ['Протоколы', 'protocols'],
  ['Обзор', 'dashboard2']
]
for (const [label, key] of navs) {
  await page.locator('.bottom-nav-link', { hasText: label }).first().click()
  await wait(700)
  await shot(page, `42-mobile-${key}`)
  report[key] = await overflowInfo(page)
  log(key, 'scrollW', report[key].scrollWidth, 'innerW', report[key].innerWidth, 'height', report[key].scrollHeight)
}

// Protocol detail modal
await page.locator('.bottom-nav-link', { hasText: 'Протоколы' }).first().click()
await wait(500)
await page.locator('.protocol-table-row button', { hasText: 'Открыть' }).first().click()
await page.waitForSelector('.modal-card')
await wait(350)
await shot(page, '43-mobile-protocol-detail', false)
report.detailModal = await page.evaluate(() => ({
  card: (() => { const r = document.querySelector('.modal-card').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) } })(),
  backdropClass: document.querySelector('.modal-backdrop').className
}))
await page.keyboard.press('Escape')
await wait(350)

// Analysis + thresholds modal
await page.locator('.bottom-nav-link', { hasText: 'Анализ' }).first().click()
await wait(700)
await page.locator('.app-main button', { hasText: 'Пороги контроля' }).first().click()
await page.waitForSelector('.threshold-grid')
await wait(350)
await shot(page, '44-mobile-thresholds', false)
report.thresholdsModal = await page.evaluate(() => ({
  backdropClass: document.querySelector('.modal-backdrop').className,
  card: (() => { const r = document.querySelector('.modal-card').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) } })()
}))
// change a threshold to verify live recalculation, then cancel
await page.locator('.threshold-input input').first().fill('65')
await page.locator('.modal-card button', { hasText: 'Сохранить пороги' }).click()
await wait(600)
await shot(page, '45-mobile-analysis-threshold-applied')
await page.keyboard.press('Escape')

// Profile modal + backup modal
await page.locator('.mobile-avatar-btn').click()
await page.waitForSelector('.profile-list')
await wait(350)
await shot(page, '46-mobile-profile', false)
await page.locator('.modal-card button', { hasText: 'Данные и резервные копии' }).click()
await page.waitForSelector('.backup-actions')
await wait(400)
await shot(page, '47-mobile-backup', false)
report.backupModal = await page.evaluate(() => ({
  backdropClass: document.querySelector('.modal-backdrop')?.className,
  cards: [...document.querySelectorAll('.modal-card')].map((c) => ({ title: c.querySelector('.modal-title')?.textContent, h: Math.round(c.getBoundingClientRect().height), w: Math.round(c.getBoundingClientRect().width) }))
}))
await page.keyboard.press('Escape')
await wait(350)

// Wizard on mobile from dashboard
await page.locator('.bottom-nav-link', { hasText: 'Обзор' }).first().click()
await wait(600)
await page.locator('.app-main button', { hasText: 'Начать протокол' }).first().click()
await page.waitForSelector('.wizard-overlay')
await wait(400)
await shot(page, '48-mobile-wizard-setup', false)
report.wizardSetupOverflow = await page.evaluate(() => ({ sw: document.querySelector('.wizard-scroll').scrollWidth, cw: document.querySelector('.wizard-scroll').clientWidth }))

await page.locator('.wizard-overlay button', { hasText: 'Сохранить и перейти' }).click()
await page.waitForSelector('#m-time')
await wait(400)
await shot(page, '49-mobile-wizard-measure-top', false)
report.wizardMeasureOverflow = await page.evaluate(() => ({ sw: document.querySelector('.wizard-scroll').scrollWidth, cw: document.querySelector('.wizard-scroll').clientWidth }))

// validation
await page.locator('.wizard-overlay button', { hasText: 'Сохранить замер' }).click()
await wait(400)
await page.locator('.wizard-scroll').evaluate((el) => el.scrollTo({ top: 0 }))
await wait(250)
await shot(page, '50-mobile-wizard-validation', false)

// fill measurement
await page.locator('.operating-inputs input').nth(0).fill('35')
await page.locator('.operating-inputs input').nth(1).fill('20')
const m1 = {
  ambient: '19', gearboxHousing: '51', engine: '67',
  gearboxBearing1: '48', gearboxBearing2: '50', gearboxBearing3: '53', gearboxBearing4: '52', gearboxBearing5: '51',
  shaftSupport1: '44', shaftSupport2: '46', shaftSupport3: '47', shaftSupport4: '45'
}
for (const [k, v] of Object.entries(m1)) await page.locator(`#m-temp-${k}`).fill(v)
await page.locator('#m-current').fill('48')
await page.locator('#m-note').fill('Мобильный тест')
await page.locator('.wizard-scroll').evaluate((el) => el.scrollTo({ top: 320 }))
await wait(300)
await shot(page, '51-mobile-wizard-measure-temps', false)
await page.locator('.wizard-scroll').evaluate((el) => el.scrollTo({ top: 900 }))
await wait(300)
await shot(page, '52-mobile-wizard-measure-current', false)
await page.locator('.wizard-overlay button', { hasText: 'Сохранить замер' }).click()
await wait(700)
await shot(page, '53-mobile-wizard-measure-saved', false)

// review
await page.locator('.wizard-step', { hasText: 'Итог' }).click()
await page.waitForSelector('.review-view')
await wait(500)
await shot(page, '54-mobile-wizard-review-top', false)
await page.locator('.wizard-scroll').evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
await wait(400)
await shot(page, '55-mobile-wizard-review-sign', false)

// sign
await page.locator('.checkbox-row').click()
await wait(200)
await page.locator('.sign-card button', { hasText: 'Подписать протокол' }).click()
await page.waitForSelector('.excel-status-card.excel-done', { timeout: 45000 })
await wait(500)
await shot(page, '56-mobile-wizard-success', false)
report.successOverflow = await page.evaluate(() => ({ sw: document.querySelector('.wizard-scroll').scrollWidth, cw: document.querySelector('.wizard-scroll').clientWidth }))
await page.locator('.success-actions button', { hasText: 'Перейти к обзору' }).click()
await page.waitForSelector('.app-shell')
await wait(700)
await shot(page, '57-mobile-dashboard-after-sign')

report.logs = logs
console.log(JSON.stringify(report, null, 2))
await browser.close()

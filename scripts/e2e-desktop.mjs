import fs from 'node:fs'
import path from 'node:path'
import { launch, shot, overflowInfo, wait, BASE, SHOTS, DOWNLOADS } from './e2e-lib.mjs'

fs.rmSync(DOWNLOADS, { recursive: true, force: true })
fs.mkdirSync(DOWNLOADS, { recursive: true })

const { browser, page, logs } = await launch({ width: 1440, height: 900 })
const downloads = []
page.on('download', async (d) => {
  const name = d.suggestedFilename()
  const target = path.join(DOWNLOADS, name)
  await d.saveAs(target)
  downloads.push(name)
})

const log = (...a) => console.log('•', ...a)
const report = {}

await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.locator('button', { hasText: 'Карпов' }).first().click()
await page.waitForSelector('.app-shell')
await wait(400)
await shot(page, '10-dashboard-desktop')
report.dashboardOverflow = await overflowInfo(page)
log('dashboard ok')

const tabs = ['Замеры', 'Анализ замеров', 'Протоколы']
for (const [i, tab] of tabs.entries()) {
  await page.locator('.sidebar-nav button', { hasText: tab }).first().click()
  await wait(700)
  await shot(page, `11-tab-${i}-${tab === 'Замеры' ? 'measure' : tab === 'Протоколы' ? 'protocols' : 'analysis'}-desktop`)
  report[`overflow_${i}`] = await overflowInfo(page)
  log('tab', tab, 'scrollW', report[`overflow_${i}`].scrollWidth, 'innerW', report[`overflow_${i}`].innerWidth)
}

// Protocols exports
const downloadByClick = async (label, selector) => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 45000 }),
    page.locator(selector).first().click()
  ])
  const file = path.join(DOWNLOADS, download.suggestedFilename())
  await download.saveAs(file)
  downloads.push(download.suggestedFilename())
  log('download', label, download.suggestedFilename(), fs.statSync(file).size)
}

await page.locator('.sidebar-nav button', { hasText: 'Протоколы' }).first().click()
await wait(500)
const protoButtons = await page.locator('.app-main button').allInnerTexts()
report.protoButtons = protoButtons.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40)
log('protocols buttons', JSON.stringify(report.protoButtons))

await downloadByClick('general', '.app-main button:has-text("Скачать общий отчёт")')
await wait(500)
await downloadByClick('allDays', '.app-main button:has-text("Все дни одним файлом")')
await wait(500)
await downloadByClick('day-25', '.day-card:has-text("25") button:has-text("Excel")')
await wait(500)

// Backup JSON via sidebar data button
await page.locator('.sidebar-data-btn').click()
await wait(400)
await shot(page, '12-backup-modal-desktop', false)
await downloadByClick('backup', '.modal-card button:has-text("Скачать резервную копию")')
await wait(300)
report.backupButtons = (await page.locator('.modal-card button').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
log('backup buttons', JSON.stringify(report.backupButtons))
await page.keyboard.press('Escape')
await wait(300)

// Start wizard
await page.locator('.sidebar-nav button', { hasText: 'Обзор' }).first().click()
await wait(400)
await page.locator('.app-main button', { hasText: 'Начать протокол' }).first().click()
await page.waitForSelector('.wizard-overlay')
await wait(300)
await page.locator('.wizard-overlay button', { hasText: 'Сохранить и перейти' }).click()
await page.waitForSelector('#m-time')
await wait(300)

// 1) Validation: try empty submit
await page.locator('.wizard-overlay button', { hasText: 'Сохранить замер' }).click()
await wait(300)
report.validationErrors = await page.locator('.wizard-overlay .field-error').allInnerTexts()
log('validation errors', report.validationErrors.length, report.validationErrors.slice(0, 4))
await page.screenshot({ path: path.join(SHOTS, '13-wizard-validation-desktop.png') })

// debug: dump all field errors + input has-error
report.errorFields = await page.evaluate(() =>
  [...document.querySelectorAll('.wizard-overlay .has-error')].map((el) => el.querySelector('label')?.innerText.replace(/\s+/g, ' ').trim())
)
log('error fields', JSON.stringify(report.errorFields))

// 2) Fill measurement 1 (single current)
await page.locator('.operating-inputs input').nth(0).fill('13')
await page.locator('.operating-inputs input').nth(1).fill('08')
const m1 = {
  ambient: '19', gearboxHousing: '48', engine: '66',
  gearboxBearing1: '45', gearboxBearing2: '47', gearboxBearing3: '49', gearboxBearing4: '50', gearboxBearing5: '51',
  shaftSupport1: '41', shaftSupport2: '43', shaftSupport3: '44', shaftSupport4: '46'
}
for (const [k, v] of Object.entries(m1)) await page.locator(`#m-temp-${k}`).fill(v)
await page.locator('#m-current').fill('52')
await page.locator('#m-note').fill('Первый замер после запуска, посторонних шумов нет.')
await page.screenshot({ path: path.join(SHOTS, '14-wizard-measure-filled-desktop.png'), fullPage: false })
await page.locator('.wizard-overlay button', { hasText: 'Сохранить замер' }).click()
await wait(600)
report.afterFirstSave = (await page.locator('.wizard-heading').innerText()).replace(/\s+/g, ' ')
log('after first save:', report.afterFirstSave)
report.errorsAfterFirst = await page.locator('.wizard-overlay .field-error').allInnerTexts()
report.formErrorBanner = await page.locator('.wizard-overlay .form-error-banner').allInnerTexts()

// 3) Second measurement in range mode
const hasSecondForm = await page.locator('#m-time').count()
if (hasSecondForm) {
  await page.locator('.mode-toggle button', { hasText: 'Диапазон' }).click()
  await wait(200)
  await page.locator('.operating-inputs input').nth(0).fill('13')
  await page.locator('.operating-inputs input').nth(1).fill('52')
  const m2 = {
    ambient: '21', gearboxHousing: '54', engine: '69',
    gearboxBearing1: '88', gearboxBearing2: '71', gearboxBearing3: '52', gearboxBearing4: '50', gearboxBearing5: '51',
    shaftSupport1: '44', shaftSupport2: '72', shaftSupport3: '45', shaftSupport4: '46'
  }
  for (const [k, v] of Object.entries(m2)) await page.locator(`#m-temp-${k}`).fill(v)
  await page.locator('#m-current-min').fill('34')
  await page.locator('#m-current-max').fill('61')
  await page.locator('#m-pressure-0').fill('12')
  await page.locator('#m-note').fill('Кратковременный рост тока и нагрев подшипника T1.')
  await shot(page, '15-wizard-measure2-range-desktop', false)
  await page.locator('.wizard-overlay button', { hasText: 'Сохранить замер' }).click()
  await wait(700)
  log('after second save:', (await page.locator('.wizard-heading').innerText()).replace(/\s+/g, ' '))
}

// 4) Go to review
await page.locator('.wizard-step', { hasText: 'Итог' }).click()
await page.waitForSelector('.review-view')
await wait(500)
await shot(page, '16-wizard-review-desktop')

// 5) Add failure
await page.locator('.review-section button', { hasText: 'Добавить запись' }).click()
await page.waitForSelector('#failure-description')
await page.locator('#failure-time').fill('14:20')
await page.locator('#failure-description').fill('Сработало тепловое реле электродвигателя')
await page.locator('#failure-cause').fill('Превышение нагрузки на валах')
await page.locator('#failure-actions').fill('Снижена подача, выполнен повторный пуск')
await shot(page, '17-wizard-failure-modal-desktop', false)
await page.locator('.modal-card button[type="submit"]').click()
await wait(500)
report.reviewFailures = await page.locator('.review-failure').count()
log('review failures', report.reviewFailures)
await shot(page, '18-wizard-review-with-failure-desktop')

// 6) Sign
await page.locator('.checkbox-row').click()
await wait(200)
const signBtn = page.locator('.sign-card button', { hasText: 'Подписать протокол' })
await signBtn.scrollIntoViewIfNeeded()
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 60000 }),
  signBtn.click()
])
const signedFile = path.join(DOWNLOADS, dl.suggestedFilename())
await dl.saveAs(signedFile)
downloads.push(dl.suggestedFilename())
log('signed daily download', dl.suggestedFilename(), fs.statSync(signedFile).size)
await page.waitForSelector('.excel-status-card.excel-done', { timeout: 30000 })
await wait(400)
await shot(page, '19-wizard-success-desktop')
report.successText = (await page.locator('.success-view').innerText()).replace(/\s+/g, ' ').slice(0, 400)

// 7) Summary report right from success screen
await Promise.all([
  page.waitForEvent('download', { timeout: 60000 }),
  page.locator('.success-actions button', { hasText: 'Скачать общий отчёт' }).click()
]).then(async ([d]) => {
  await d.saveAs(path.join(DOWNLOADS, d.suggestedFilename()))
  downloads.push(d.suggestedFilename())
  log('success general download', d.suggestedFilename())
})
await wait(500)
await page.screenshot({ path: path.join(SHOTS, '20-wizard-success-after-summary-desktop.png') })

// 8) Back to dashboard
await page.locator('.success-actions button', { hasText: 'Перейти к обзору' }).click()
await page.waitForSelector('.app-shell')
await wait(600)
await shot(page, '21-dashboard-after-sign-desktop')
report.dashboardAfter = (await page.locator('.app-main').innerText()).replace(/\s+/g, ' ').slice(0, 500)

report.downloads = downloads
report.logs = logs
console.log(JSON.stringify(report, null, 2))
await browser.close()

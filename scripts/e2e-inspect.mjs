import { launch, shot, BASE, wait } from './e2e-lib.mjs'

const { browser, page, logs } = await launch()
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.locator('button', { hasText: 'Карпов' }).first().click()
await wait(400)
await page.locator('.app-shell button', { hasText: 'Начать протокол' }).first().click()
await wait(400)
await page.locator('.wizard-overlay button', { hasText: 'Сохранить и перейти' }).click()
await wait(600)
const fields = await page.evaluate(() =>
  [...document.querySelectorAll('.wizard-overlay input, .wizard-overlay select, .wizard-overlay textarea')].map((el) => ({
    tag: el.tagName,
    id: el.id,
    type: el.type,
    inputmode: el.inputMode,
    value: el.value,
    label: el.labels?.[0]?.innerText.replace(/\s+/g, ' ').trim() || el.getAttribute('aria-label') || ''
  }))
)
console.log(JSON.stringify(fields, null, 2))
const buttons = await page.evaluate(() =>
  [...document.querySelectorAll('.wizard-overlay button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim() || b.getAttribute('aria-label'))
)
console.log(JSON.stringify(buttons, null, 2))
await shot(page, '04-wizard-measure-desktop', true)
console.log('LOGS', logs)
await browser.close()

import fs from 'node:fs'
import { launch, shot, wait, BASE } from './e2e-lib.mjs'

const oldSeedPath = process.argv[2]
if (!oldSeedPath) {
  console.error('Укажите путь к JSON со старым seed (до обновления архива): node scripts/e2e-migrate.mjs path/to/old-seed.json')
  process.exit(1)
}
const oldSeed = JSON.parse(fs.readFileSync(oldSeedPath, 'utf8'))
const userProtocol = {
  id: 'p-user-migration-test',
  number: 6,
  date: '2026-12-29',
  mixerSerial: '1',
  engineerId: 'karpov',
  motor: { model: 'ELDIN A180S4У2', powerKw: 22, ratedCurrentA: 43, idleCurrentA: 23 },
  status: 'signed',
  measurements: [
    {
      id: 'm-user-1',
      time: '09:00',
      operatingHours: 35,
      operatingMinutes: 5,
      temperatures: {
        ambient: 18, gearboxHousing: 40, gearboxBearing1: 38, gearboxBearing2: 39, gearboxBearing3: 41,
        gearboxBearing4: 40, gearboxBearing5: 39, shaftSupport1: 36, shaftSupport2: 37, shaftSupport3: 38,
        shaftSupport4: 37, engine: 55
      },
      current: { min: 45, max: 50 },
      pressures: [0, 0, 0, 0],
      note: 'Пользовательский протокол',
      createdAt: '2026-12-29T09:00:00'
    }
  ],
  failures: [],
  createdAt: '2026-12-29T08:50:00',
  signedAt: '2026-12-29T09:10:00',
  source: 'app'
}
const stored = {
  version: 1,
  protocols: [...oldSeed.protocols, userProtocol],
  thresholds: { ...oldSeed.thresholds, currentWarnPct: 110 }
}

const { browser, page, logs } = await launch({ width: 1440, height: 900 })
await page.addInitScript((value) => {
  localStorage.setItem('mixer-protocol-data-v1', value)
}, JSON.stringify(stored))
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.locator('button', { hasText: 'Карпов' }).first().click()
await page.waitForSelector('.app-shell')
await wait(700)

const result = await page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem('mixer-protocol-data-v1'))
  const imports = data.protocols.filter((p) => p.source === 'import')
  return {
    total: data.protocols.length,
    imports: imports.map((p) => ({
      date: p.date,
      number: p.number,
      measurements: p.measurements.length,
      failures: p.failures.length,
      actions: p.failures.map((f) => f.actions)
    })),
    own: data.protocols.filter((p) => p.source !== 'import').map((p) => p.id),
    currentWarnPct: data.thresholds.currentWarnPct
  }
})
console.log(JSON.stringify(result, null, 2))

// Protocols tab should show the refreshed archive + user's own protocol
await page.locator('.sidebar-nav button', { hasText: 'Протоколы' }).first().click()
await wait(600)
const dayCards = await page.locator('.day-card').allInnerTexts()
console.log('DAY CARDS', dayCards.map((t) => t.replace(/\s+/g, ' ').slice(0, 80)))
const tableRows = await page.locator('.protocol-table-row').allInnerTexts()
console.log('TABLE ROWS', tableRows.map((t) => t.replace(/\s+/g, ' ').slice(0, 90)))
await shot(page, '30-protocols-after-migration')
await page.locator('.sidebar-nav button', { hasText: 'Анализ замеров' }).first().click()
await wait(700)
await shot(page, '31-analysis-after-migration')
console.log('LOGS', logs)
await browser.close()

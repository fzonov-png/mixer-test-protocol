import fs from 'node:fs'
import path from 'node:path'
import { launch, shot, wait, BASE, DOWNLOADS } from './e2e-lib.mjs'

const report = {}
const { browser, page, logs } = await launch({ width: 1440, height: 900 })
const json = (name, value) => console.log(name + ':', JSON.stringify(value, null, 2))

// ---------------------------------------------------------------------------
// 1. PWA assets over HTTP
// ---------------------------------------------------------------------------
const html = await (await fetch(BASE)).text()
const manifestHref = html.match(/<link[^>]+rel="manifest"[^>]+href="([^"]+)"/)?.[1] ?? null
const iconHref = html.match(/<link[^>]+rel="apple-touch-icon"[^>]+href="([^"]+)"/)?.[1] ?? null
const manifestUrl = new URL(manifestHref ?? 'manifest.webmanifest', BASE).href
const manifestRes = await fetch(manifestUrl)
const manifest = await manifestRes.json()
const iconChecks = []
for (const icon of manifest.icons ?? []) {
  const url = new URL(icon.src, manifestUrl).href
  const res = await fetch(url)
  iconChecks.push({ src: icon.src, sizes: icon.sizes, purpose: icon.purpose, status: res.status, bytes: (await res.arrayBuffer()).byteLength })
}
const swRes = await fetch(new URL('sw.js', BASE))
const swText = await swRes.text()
report.http = {
  index: 200,
  manifestHref,
  manifestStatus: manifestRes.status,
  name: manifest.name,
  shortName: manifest.short_name,
  display: manifest.display,
  startUrl: manifest.start_url,
  theme: manifest.theme_color,
  icons: iconChecks,
  appleIcon: iconHref,
  swStatus: swRes.status,
  swBytes: swText.length,
  swPrecacheEntries: (swText.match(/url:"[^"]+"/g) ?? []).length
}
json('PWA_HTTP', report.http)

// ---------------------------------------------------------------------------
// 2. Service worker registration + engineer persistence on reload
// ---------------------------------------------------------------------------
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.locator('button', { hasText: 'Карпов' }).first().click()
await page.waitForSelector('.app-shell')
await wait(600)
const swState = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return { supported: false }
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), 8000))
  ])
  if (!registration) return { supported: true, ready: false }
  const keys = 'caches' in window ? await caches.keys() : []
  return { supported: true, ready: true, scope: registration.scope, active: registration.active?.scriptURL, controller: !!navigator.serviceWorker.controller, caches: keys }
})
json('SW_STATE_1', swState)
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('.app-shell', { timeout: 8000 })
await wait(500)
const afterReload = await page.evaluate(async () => ({
  stillInApp: !!document.querySelector('.app-shell'),
  engineerName: sessionStorage.getItem('mixer-protocol-engineer-session'),
  controller: 'serviceWorker' in navigator ? !!navigator.serviceWorker.controller : false,
  standalone: window.matchMedia('(display-mode: standalone)').matches
}))
json('AFTER_RELOAD', afterReload)

// ---------------------------------------------------------------------------
// 3. Backup export
// ---------------------------------------------------------------------------
fs.mkdirSync(DOWNLOADS, { recursive: true })
await page.locator('.sidebar-data-btn').click()
await page.waitForSelector('.backup-actions')
await wait(300)
const resetLabel = await page.locator('.backup-action-danger small').innerText()
json('BACKUP_MODAL', { resetLabel })
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('.backup-action', { hasText: 'Скачать резервную копию' }).click()
])
const backupPath = path.join(DOWNLOADS, 'backup-check.json')
await download.saveAs(backupPath)
const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'))
report.backup = {
  suggested: download.suggestedFilename(),
  bytes: fs.statSync(backupPath).size,
  protocols: backup.protocols.length,
  measurements: backup.protocols.reduce((s, p) => s + p.measurements.length, 0),
  dates: backup.protocols.map((p) => p.date),
  thresholds: backup.thresholds
}
json('BACKUP_EXPORT', report.backup)

// ---------------------------------------------------------------------------
// 4. Backup import: old-style archive + new user protocol №5 + custom threshold
// ---------------------------------------------------------------------------
const ownProtocol = {
  id: 'p-user-backup-test',
  number: 5,
  date: '2026-12-29',
  mixerSerial: '1',
  engineerId: 'karpov',
  motor: { model: 'ELDIN A180S4У2', powerKw: 22, ratedCurrentA: 43, idleCurrentA: 23 },
  status: 'signed',
  measurements: [
    {
      id: 'm-b1',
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
      note: 'Протокол из резервной копии',
      createdAt: '2026-12-29T09:00:00'
    }
  ],
  failures: [],
  createdAt: '2026-12-29T08:50:00',
  signedAt: '2026-12-29T09:10:00',
  source: 'app'
}
// Simulate an older backup: only 4 archive protocols, custom threshold, plus the user's protocol №5.
const oldBackup = JSON.parse(JSON.stringify(backup))
oldBackup.protocols = [...oldBackup.protocols.filter((p) => p.date !== '2026-12-28'), ownProtocol]
oldBackup.thresholds.currentWarnPct = 110
oldBackup.thresholds.engineWarn = 68

await page.locator('.modal-card input[type=file]').setInputFiles({
  name: 'backup-old.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(oldBackup), 'utf8')
})
await page.waitForSelector('.backup-actions', { state: 'detached', timeout: 8000 })
await wait(700)
const imported = await page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem('mixer-protocol-data-v1'))
  return {
    total: data.protocols.length,
    imports: data.protocols.filter((p) => p.source === 'import').map((p) => ({ n: p.number, date: p.date, m: p.measurements.length, f: p.failures.length })),
    own: data.protocols.filter((p) => p.source !== 'import').map((p) => ({ id: p.id, n: p.number, date: p.date })),
    thresholds: data.thresholds
  }
})
json('AFTER_IMPORT', imported)
await shot(page, '70-dashboard-after-backup-import')

// ---------------------------------------------------------------------------
// 5. Invalid backup shows validation error and keeps data
// ---------------------------------------------------------------------------
await page.locator('.sidebar-data-btn').click()
await page.waitForSelector('.backup-actions')
await wait(250)
await page.locator('.modal-card input[type=file]').setInputFiles({
  name: 'broken.json',
  mimeType: 'application/json',
  buffer: Buffer.from('{"protocols": "oops"}', 'utf8')
})
await page.waitForSelector('.form-error-banner', { timeout: 5000 })
const errText = await page.locator('.form-error-banner').innerText()
const afterBroken = await page.evaluate(() => JSON.parse(localStorage.getItem('mixer-protocol-data-v1')).protocols.length)
await shot(page, '71-backup-import-error', false)
json('INVALID_IMPORT', { errText, protocolsKept: afterBroken })
await page.keyboard.press('Escape')
await wait(300)

// ---------------------------------------------------------------------------
// 6. Reset to seed with confirmation
// ---------------------------------------------------------------------------
await page.locator('.sidebar-data-btn').click()
await page.waitForSelector('.backup-actions')
await wait(250)
await page.locator('.backup-action', { hasText: 'Сбросить к исходным данным' }).click()
await page.waitForSelector('.confirm-body')
await wait(250)
const confirmText = (await page.locator('.confirm-body').innerText()).replace(/\s+/g, ' ')
await shot(page, '72-reset-confirm', false)
await page.locator('.modal-card button', { hasText: 'Сбросить данные' }).click()
await wait(800)
const reset = await page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem('mixer-protocol-data-v1'))
  return {
    total: data.protocols.length,
    dates: data.protocols.map((p) => p.date),
    measurements: data.protocols.reduce((s, p) => s + p.measurements.length, 0),
    thresholds: data.thresholds,
    openModals: document.querySelectorAll('.modal-card').length,
    toast: document.querySelector('.toast')?.textContent?.trim() ?? null
  }
})
json('CONFIRM_AND_RESET', { confirmText, reset })
await shot(page, '73-dashboard-after-reset')

console.log('LOGS', JSON.stringify(logs))
await browser.close()
